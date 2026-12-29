// Cria o acesso de um dono e liga ao negócio. Só administrador pode chamar.
// Publicar em Supabase > Edge Functions, com o nome "criar-dono". As chaves já existem lá dentro.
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

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const quem = createClient(url, chave('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY'),
      { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
    const { data: admin } = await quem.rpc('eh_admin');
    if (admin !== true) return resposta({ erro: 'Só o administrador pode criar acessos.' }, 403);

    const corpo = await req.json();
    const email = String(corpo.email ?? '').trim().toLowerCase();
    const senha = String(corpo.senha ?? '');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return resposta({ erro: 'Confira o e-mail.' }, 400);
    if (senha && senha.length < 8) return resposta({ erro: 'A senha precisa de pelo menos 8 caracteres.' }, 400);
    const { data: negocio } = await quem.from('negocios').select('id, dono_id').eq('id', corpo.negocio_id).single();
    if (!negocio) return resposta({ erro: 'Negócio não encontrado.' }, 404);

    const mestre = createClient(url, chave('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
    let usuario = null;
    for (let page = 1; !usuario; page++) {
      const { data, error } = await mestre.auth.admin.listUsers({ page, perPage: 200 });
      if (error) throw error;
      usuario = data.users.find((u) => u.email?.toLowerCase() === email) ?? null;
      if (data.users.length < 200) break;
    }

    let feito = 'ligado';
    if (!usuario) {
      if (!senha) return resposta({ erro: 'Crie uma senha para este novo acesso.' }, 400);
      const { data, error } = await mestre.auth.admin.createUser({ email, password: senha, email_confirm: true });
      if (error) throw error;
      usuario = data.user;
      feito = 'criado';
    } else if (senha && negocio.dono_id === usuario.id) {
      // Só redefine a senha de quem já é o dono deste negócio, e nunca a de um administrador.
      const { data: ehAdmin, error: falha } = await mestre.from('admins').select('user_id').eq('user_id', usuario.id);
      if (falha) throw falha;
      if (ehAdmin.length) return resposta({ erro: 'A senha de administrador não é trocada por aqui.' }, 403);
      const { error } = await mestre.auth.admin.updateUserById(usuario.id, { password: senha });
      if (error) throw error;
      feito = 'senha';
    }

    const { error } = await quem.from('negocios').update({ dono_id: usuario!.id }).eq('id', negocio.id).select().single();
    if (error) throw error;
    return resposta({ feito });
  } catch (erro) {
    console.error(erro);
    return resposta({ erro: 'Não deu certo. Veja o registro da função no Supabase.' }, 500);
  }
});
