#!/bin/sh
# Ponta a ponta: Postgres local + PostgREST (a API do Supabase) + navegador. Uso: POSTGREST=/caminho/postgrest ./testar-app.sh
cd "$(dirname "$0")"
BIN=$(ls -d /usr/lib/postgresql/*/bin | tail -1); D=$(mktemp -d); chown postgres "$D"
cp ../banco/instalar_tudo.sql imita_supabase.sql "$D"
cat > "$D/extra.sql" <<'SQL'
create or replace function auth.uid() returns uuid language sql stable as
  $$ select (nullif(current_setting('request.jwt.claims', true), '')::json->>'sub')::uuid $$;
create role authenticator login noinherit; grant anon, authenticated to authenticator;
insert into auth.users values ('00000000-0000-0000-0000-00000000000a');
insert into admins values ('00000000-0000-0000-0000-00000000000a');
SQL
chmod 644 "$D"/*.sql
su postgres -c "$BIN/initdb -D $D/db -A trust >/dev/null && $BIN/pg_ctl -D $D/db -o \"-k $D -p 54329 -h 127.0.0.1\" -l $D/log start >/dev/null"
su postgres -c "cd $D && psql -h $D -p 54329 -q -v ON_ERROR_STOP=1 -f imita_supabase.sql -f instalar_tudo.sql -f extra.sql" || exit 1
PGRST_DB_URI=postgres://authenticator@127.0.0.1:54329/postgres PGRST_DB_SCHEMAS=public PGRST_DB_ANON_ROLE=anon PGRST_SERVER_PORT=54330 \
  PGRST_JWT_SECRET='segredo-somente-para-teste-com-32-caracteres!' "${POSTGREST:-postgrest}" > "$D/api.log" 2>&1 & API=$!
node e2e/servidor.js & WEB=$!
sleep 3
node e2e/app.js; R=$?
kill $API $WEB; su postgres -c "$BIN/pg_ctl -D $D/db stop >/dev/null"; rm -rf "$D"; exit $R
