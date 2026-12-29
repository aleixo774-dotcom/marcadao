import http from 'node:http';
const Deno = { env: { get: (k: string) => process.env[k] }, serve: (h: (r: Request) => Promise<Response>) => http.createServer(async (q, s) => {
  const partes: Buffer[] = []; for await (const p of q) partes.push(p);
  const r = await h(new Request('http://x/', { method: q.method, headers: q.headers as any, body: partes.length ? Buffer.concat(partes) : undefined }));
  s.writeHead(r.status, Object.fromEntries(r.headers)); s.end(Buffer.from(await r.arrayBuffer()));
}).listen(PORTA) };
