#!/bin/sh
# Ponta a ponta: Postgres local + PostgREST (a API do Supabase) + navegador. Uso: POSTGREST=/caminho/postgrest ./testar-app.sh
cd "$(dirname "$0")"
BIN=$(ls -d /usr/lib/postgresql/*/bin | tail -1); D=$(mktemp -d); chown postgres "$D"
cp ../banco/instalar_tudo.sql imita_supabase.sql "$D"
cat > "$D/extra.sql" <<'SQL'
create or replace function auth.uid() returns uuid language sql stable as
  $$ select (nullif(current_setting('request.jwt.claims', true), '')::json->>'sub')::uuid $$;
grant all on all tables in schema public to service_role;
create role authenticator login noinherit; grant anon, authenticated, service_role to authenticator;
insert into auth.users values ('00000000-0000-0000-0000-00000000000a');
insert into admins values ('00000000-0000-0000-0000-00000000000a');
SQL
chmod 644 "$D"/*.sql
su postgres -c "$BIN/initdb -D $D/db -A trust >/dev/null && $BIN/pg_ctl -D $D/db -o \"-k $D -p 54329 -h 127.0.0.1\" -l $D/log start >/dev/null"
su postgres -c "cd $D && psql -h $D -p 54329 -q -v ON_ERROR_STOP=1 -f imita_supabase.sql -f instalar_tudo.sql -f extra.sql" || exit 1
PGRST_DB_URI=postgres://authenticator@127.0.0.1:54329/postgres PGRST_DB_SCHEMAS=public PGRST_DB_ANON_ROLE=anon PGRST_SERVER_PORT=54330 \
  PGRST_JWT_SECRET='segredo-somente-para-teste-com-32-caracteres!' "${POSTGREST:-postgrest}" > "$D/api.log" 2>&1 & API=$!
node e2e/servidor.js & WEB=$!
# Roda a função de acesso em Node, com o mesmo código que vai para o Supabase.
npm i --silent --prefix "$D/fn" @supabase/supabase-js@2 >/dev/null 2>&1 || exit 1
SERVICO=$(node -e "const c=require('crypto'),b=o=>Buffer.from(JSON.stringify(o)).toString('base64url'),x=b({alg:'HS256',typ:'JWT'})+'.'+b({role:'service_role'});console.log(x+'.'+c.createHmac('sha256','segredo-somente-para-teste-com-32-caracteres!').update(x).digest('base64url'))")
roda() { # $1 = função, $2 = porta
  { sed "s#PORTA#$2#" e2e/deno.js; sed "s#npm:@supabase/supabase-js@2#@supabase/supabase-js#" ../../supabase/functions/$1/index.ts; } > "$D/fn/$1.mts"
  SUPABASE_URL=http://127.0.0.1:54331 SUPABASE_ANON_KEY=teste SUPABASE_SERVICE_ROLE_KEY="$SERVICO" PUSH_TESTE=127.0.0.1:54334 node --experimental-strip-types "$D/fn/$1.mts" > "$D/$1.log" 2>&1 &
}
roda criar-dono 54332; FN=$!
roda avisar 54333; FN2=$!
sleep 2
sleep 3
node e2e/app.js; R=$?
cp "$D/avisar.log" "$D/criar-dono.log" "$D/api.log" /tmp/claude-0/s/039262392716/scratchpad/ 2>/dev/null; kill $API $WEB $FN $FN2; su postgres -c "$BIN/pg_ctl -D $D/db stop >/dev/null"; rm -rf "$D"; exit $R
