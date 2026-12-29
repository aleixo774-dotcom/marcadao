// Imita o Supabase para teste: serve o app, repassa /rest/v1 ao PostgREST e faz um login de mentira.
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const APP = path.resolve(__dirname, '../../../app'), SEGREDO = 'segredo-somente-para-teste-com-32-caracteres!';
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = c => { const x = b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64(c); return x + '.' + crypto.createHmac('sha256', SEGREDO).update(x).digest('base64url'); };
const USUARIOS = { 'admin@teste.com': '00000000-0000-0000-0000-00000000000a' };
http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname.startsWith('/rest/v1')) {
    const h = { ...req.headers }; delete h.apikey; delete h.host;
    if (!h.authorization || !h.authorization.includes('.')) delete h.authorization;
    const p = http.request({ port: 54330, method: req.method, path: req.url.slice(8), headers: h }, r => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
    return req.pipe(p);
  }
  if (url.pathname === '/auth/v1/token') {
    let body = ''; req.on('data', d => body += d); return req.on('end', () => {
      const { email, password } = JSON.parse(body), id = USUARIOS[email];
      if (!id || password !== 'senha-de-teste') { res.writeHead(400, { 'content-type': 'application/json' }); return res.end('{"error":"invalid_grant","msg":"Invalid login"}'); }
      const exp = Math.floor(Date.now() / 1000) + 3600, user = { id, email, aud: 'authenticated', role: 'authenticated' };
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ access_token: jwt({ sub: id, role: 'authenticated', exp }), refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: exp, user }));
    });
  }
  if (url.pathname.startsWith('/auth/v1')) { res.writeHead(204); return res.end(); }
  const nome = url.pathname === '/' ? 'index.html' : path.basename(url.pathname);
  if (nome === 'config.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end("window.MARCADAO={url:location.origin,chave:'teste'}"); }
  fs.readFile(path.join(APP, nome), (e, d) => { res.writeHead(e ? 404 : 200, { 'content-type': { '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' }[path.extname(nome)] || 'text/html; charset=utf-8' }); res.end(d); });
}).listen(54331);
