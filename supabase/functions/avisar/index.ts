// Manda o aviso "tem novidade na agenda" para o celular do dono (Web Push, sem dados do cliente).
// Publicar em Supabase > Edge Functions com o nome "avisar". As chaves do aviso são criadas sozinhas.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-retry-count, traceparent, tracestate, baggage',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const resposta = (corpo: unknown, status = 200) => Response.json(corpo, { status, headers: cors });
const chave = (nova: string, antiga: string) => {
  const json = Deno.env.get(nova);
  return (json && JSON.parse(json).default) || Deno.env.get(antiga)!;
};
const b64 = (d: ArrayBuffer | Uint8Array | string) =>
  btoa(String.fromCharCode(...(typeof d === 'string' ? new TextEncoder().encode(d) : new Uint8Array(d as ArrayBuffer))))
    .replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const ALG = { name: 'ECDSA', namedCurve: 'P-256' };
// Só envia para os serviços de aviso dos navegadores.
const permitido = (endpoint: string) => {
  try {
    const u = new URL(endpoint), extra = Deno.env.get('PUSH_TESTE');
    if (extra && u.host === extra) return true;
    return u.protocol === 'https:' && /(^|\.)(googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)$/.test(u.hostname);
  } catch { return false; }
};

async function chaves(db: any) {
  const ler = async () => (await db.from('config_servidor').select('valor').eq('chave', 'push').maybeSingle()).data?.valor;
  let v = await ler();
  if (!v) {
    const par = await crypto.subtle.generateKey(ALG, true, ['sign', 'verify']) as CryptoKeyPair;
    const novo = { publica: b64(await crypto.subtle.exportKey('raw', par.publicKey)), privada: await crypto.subtle.exportKey('jwk', par.privateKey) };
    await db.from('config_servidor').insert({ chave: 'push', valor: novo }); // se duas chamadas chegarem juntas, vale a primeira
    v = await ler();
  }
  return v;
}

async function enviar(db: any, endpoint: string, v: any) {
  if (!permitido(endpoint)) return false;
  const dados = b64(JSON.stringify({ typ: 'JWT', alg: 'ES256' })) + '.' +
    b64(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 3600, sub: 'https://marcadao.aleixo774.workers.dev' }));
  const k = await crypto.subtle.importKey('jwk', v.privada, ALG, false, ['sign']);
  const assinatura = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k, new TextEncoder().encode(dados));
  const r = await fetch(endpoint, { method: 'POST', redirect: 'error', headers: { TTL: '86400', Urgency: 'high', Authorization: `vapid t=${dados}.${b64(assinatura)}, k=${v.publica}` } });
  if (r.status === 404 || r.status === 410) await db.from('inscricoes').delete().eq('endpoint', endpoint);
  return r.ok;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const db = createClient(Deno.env.get('SUPABASE_URL')!, chave('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
    const corpo = await req.json();
    if (corpo.acao === 'chave') return resposta({ chave: (await chaves(db)).publica });

    // Quem chama só informa o código do horário. Cada novidade avisa uma única vez.
    const codigo = String(corpo.codigo ?? '');
    if (!/^[0-9a-f-]{36}$/i.test(codigo)) return resposta({ erro: 'Código inválido.' }, 400);
    const { data: a } = await db.from('agendamentos').select('negocio_id, status, cancelado_por').eq('codigo', codigo).maybeSingle();
    if (!a) return resposta({ enviados: 0 });
    const campo = a.status === 'cancelado' && a.cancelado_por === 'cliente' ? 'avisou_cancel' : ['pedido', 'marcado'].includes(a.status) ? 'avisou_novo' : null;
    if (!campo) return resposta({ enviados: 0 });
    const { data: primeiro } = await db.from('agendamentos').update({ [campo]: true }).eq('codigo', codigo).eq(campo, false).select('id');
    if (!primeiro?.length) return resposta({ enviados: 0 });

    const { data: negocio } = await db.from('negocios').select('dono_id').eq('id', a.negocio_id).single();
    const quem = negocio.dono_id ? [negocio.dono_id] : (await db.from('admins').select('user_id')).data.map((x: any) => x.user_id);
    const { data: aparelhos } = await db.from('inscricoes').select('endpoint').in('user_id', quem).limit(20);
    const v = await chaves(db);
    const feitos = await Promise.all((aparelhos ?? []).map((i: any) => enviar(db, i.endpoint, v).catch(() => false)));
    return resposta({ enviados: feitos.filter(Boolean).length });
  } catch (erro) {
    console.error(erro);
    return resposta({ erro: 'Não deu para avisar.' }, 500);
  }
});
