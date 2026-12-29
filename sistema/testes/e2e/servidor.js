// Imita o Supabase para teste: serve o app, repassa /rest/v1 ao PostgREST e faz um login de mentira.
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const APP = path.resolve(__dirname, '../../../app'), SEGREDO = 'segredo-somente-para-teste-com-32-caracteres!';
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = c => { const x = b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64(c); return x + '.' + crypto.createHmac('sha256', SEGREDO).update(x).digest('base64url'); };
const USUARIOS = { 'admin@teste.com': { id: '00000000-0000-0000-0000-00000000000a', senha: 'senha-de-teste' } };
const sql = c => require('child_process').execFileSync('psql', ['-h', '127.0.0.1', '-p', '54329', '-U', 'postgres', '-qc', c]);
const json = (res, st, o) => { res.writeHead(st, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
const corpo = req => new Promise(ok => { let b = ''; req.on('data', d => b += d); req.on('end', () => ok(b ? JSON.parse(b) : {})); });
const publico = ([email, u]) => ({ id: u.id, email, aud: 'authenticated', role: 'authenticated' });
http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname.startsWith('/rest/v1')) {
    const h = { ...req.headers }; delete h.apikey; delete h.host;
    if (!h.authorization || !h.authorization.includes('.')) delete h.authorization;
    const p = http.request({ port: 54330, method: req.method, path: req.url.slice(8), headers: h }, r => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
    return req.pipe(p);
  }
  if (url.pathname === '/auth/v1/token') return corpo(req).then(({ email, password }) => {
    const u = USUARIOS[email];
    if (!u || password !== u.senha) return json(res, 400, { error: 'invalid_grant', msg: 'Invalid login' });
    const exp = Math.floor(Date.now() / 1000) + 3600;
    json(res, 200, { access_token: jwt({ sub: u.id, role: 'authenticated', exp }), refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: exp, user: publico([email, u]) });
  });
  if (url.pathname.startsWith('/auth/v1/admin/users')) return corpo(req).then(c => {
    const id = url.pathname.split('/')[5];
    if (req.method === 'GET') return json(res, 200, { users: Object.entries(USUARIOS).map(publico), aud: 'authenticated' });
    if (req.method === 'POST') { const novo = { id: crypto.randomUUID(), senha: c.password }; sql(`insert into auth.users values ('${novo.id}')`); USUARIOS[c.email] = novo; return json(res, 200, publico([c.email, novo])); }
    const par = Object.entries(USUARIOS).find(([, u]) => u.id === id); par[1].senha = c.password; json(res, 200, publico(par));
  });
  if (url.pathname === '/auth/v1/user') return corpo(req).then(c => {
    const sub = JSON.parse(Buffer.from(req.headers.authorization.split('.')[1], 'base64url')).sub;
    const par = Object.entries(USUARIOS).find(([, u]) => u.id === sub); if (c.password) par[1].senha = c.password; json(res, 200, publico(par));
  });
  if (url.pathname.startsWith('/functions/v1/')) {
    const p = http.request({ port: url.pathname.endsWith('avisar') ? 54333 : 54332, method: req.method, path: '/', headers: req.headers }, r => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
    return req.pipe(p);
  }
  if (url.pathname.startsWith('/auth/v1')) { res.writeHead(204); return res.end(); }
  const nome = url.pathname === '/' ? 'index.html' : path.basename(url.pathname);
  if (nome === 'config.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end("window.MARCADAO={url:location.origin,chave:'teste'}"); }
  fs.readFile(path.join(APP, nome), (e, d) => { res.writeHead(e ? 404 : 200, { 'content-type': { '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' }[path.extname(nome)] || 'text/html; charset=utf-8' }); res.end(d); });
}).listen(54331);
// faz o papel do serviço de avisos do navegador e guarda o que chegou
const avisos = [];
http.createServer((req, res) => {
  if (req.method === 'GET') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(avisos)); }
  avisos.push(req.headers.authorization); res.writeHead(201); res.end();
}).listen(54334);
