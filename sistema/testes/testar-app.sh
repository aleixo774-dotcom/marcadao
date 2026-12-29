#!/bin/sh
# Ponta a ponta: Postgres local + PostgREST (a API do Supabase) + navegador. Uso: POSTGREST=/caminho/postgrest ./testar-app.sh
cd "$(dirname "$0")"
BIN=$(ls -d /usr/lib/postgresql/*/bin | tail -1); D=$(mktemp -d); chown postgres "$D"
cp ../banco/instalar_tudo.sql imita_supabase.sql "$D"
cat > "$D/extra.sql" <<'SQL'
create or replace function auth.uid() returns uuid language sql stable as
  $$ select (nullif(current_setting('request.jwt.claims', true), '')::json->>'sub')::uuid $$;
create role service_role nologin bypassrls; grant usage on schema public to service_role; grant all on all tables in schema public to service_role;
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
{ cat <<'JS'
import http from 'node:http';
const Deno = { env: { get: (k: string) => process.env[k] }, serve: (h: (r: Request) => Promise<Response>) => http.createServer(async (q, s) => {
  const partes: Buffer[] = []; for await (const p of q) partes.push(p);
  const r = await h(new Request('http://x/', { method: q.method, headers: q.headers as any, body: partes.length ? Buffer.concat(partes) : undefined }));
  s.writeHead(r.status, Object.fromEntries(r.headers)); s.end(Buffer.from(await r.arrayBuffer()));
}).listen(54332) };
JS
sed "s#npm:@supabase/supabase-js@2#@supabase/supabase-js#" ../../supabase/functions/criar-dono/index.ts; } > "$D/fn/fn.mts"
SUPABASE_URL=http://127.0.0.1:54331 SUPABASE_ANON_KEY=teste SUPABASE_SERVICE_ROLE_KEY="$SERVICO" node --experimental-strip-types "$D/fn/fn.mts" > "$D/fn.log" 2>&1 & FN=$!
sleep 3
node e2e/app.js; R=$?
kill $API $WEB $FN; su postgres -c "$BIN/pg_ctl -D $D/db stop >/dev/null"; rm -rf "$D"; exit $R
