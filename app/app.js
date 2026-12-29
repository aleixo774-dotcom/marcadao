const db = supabase.createClient(MARCADAO.url, MARCADAO.chave);
const FUSO = 'America/Sao_Paulo';
const Q = new URLSearchParams(location.search), SLUG = Q.get('n'), CODIGO = Q.get('c');
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const brl = v => 'R$ ' + Number(v).toLocaleString('pt-BR', { minimumFractionDigits: v % 1 ? 2 : 0 });
const diaISO = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: FUSO }).format(d);
const mais = (dia, n) => { const d = new Date(dia + 'T12:00:00-03:00'); d.setDate(d.getDate() + n); return diaISO(d); };
const hora = t => new Date(t).toLocaleTimeString('pt-BR', { timeZone: FUSO, hour: '2-digit', minute: '2-digit' });
const diaCurto = d => new Date((d.length === 10 ? d + 'T12:00:00-03:00' : d)).toLocaleDateString('pt-BR', { timeZone: FUSO, weekday: 'short', day: '2-digit', month: '2-digit' }).replace('.', '');
const TIPOS = { padrao: 'Atendimento', moto: 'Moto', carro: 'Carro', suv: 'SUV / picape', pequeno: 'Pet pequeno', medio: 'Pet médio', grande: 'Pet grande' };
const STATUS = { pedido: 'aguardando', marcado: 'marcado', andamento: 'em andamento', pronto: 'pronto', entregue: 'entregue', cancelado: 'cancelado' };
const MODELOS = {
  lava: ['Lava-rápido', [['Lavagem simples', 'moto', 25, 20], ['Completa', 'moto', 40, 35], ['Lavagem simples', 'carro', 40, 30], ['Completa', 'carro', 70, 60], ['Detalhada', 'carro', 150, 120], ['Lavagem simples', 'suv', 55, 40], ['Completa', 'suv', 90, 75]]],
  pet: ['Pet shop', [['Banho', 'pequeno', 45, 40], ['Banho', 'medio', 60, 60], ['Banho', 'grande', 80, 75], ['Banho e tosa', 'pequeno', 75, 70], ['Banho e tosa', 'medio', 100, 90]]],
  barbearia: ['Barbearia', [['Corte', 'padrao', 40, 30], ['Barba', 'padrao', 30, 30], ['Corte e barba', 'padrao', 65, 60]]],
  outro: ['Outro serviço', [['Atendimento', 'padrao', 50, 30]]]
};
const botao = (a, v, txt, on, extra = '') => `<button type="button" data-a="${a}" data-v="${esc(v)}" class="${on ? 'on' : ''}" aria-pressed="${!!on}" ${extra}>${txt}</button>`;
let avisoT;
function toast(t) { const e = $('#toast'); e.textContent = t; e.style.display = 'block'; clearTimeout(avisoT); avisoT = setTimeout(() => e.style.display = 'none', 4000); }
async function pede(consulta) { const { data, error } = await consulta; if (error) { toast(error.code === 'P0001' ? error.message : 'Não deu certo. Confira a internet e tente de novo.'); console.warn(error.message); throw error; } return data; }
const guarda = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
const le = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const tela = (html, pe = '') => { $('#app').innerHTML = `<div class="col">${html}</div>${pe ? `<div class="pe"><div>${pe}</div></div>` : ''}`; };

/* ---------- cliente: agendar ---------- */
const C = { passo: 1, tipo: '', serv: '', dia: diaISO(), hora: '', horas: null, nome: le('mc-nome') || '', fone: le('mc-fone') || '', loja: null, enviando: false };
function servico() { return C.loja.servicos.find(s => s.id === C.serv); }
function telaCliente() {
  const l = C.loja, tipos = [...new Set(l.servicos.map(s => s.tipo))];
  if (!tipos.includes(C.tipo)) C.tipo = tipos.includes('carro') ? 'carro' : tipos[0];
  const doTipo = l.servicos.filter(s => s.tipo === C.tipo);
  if (!doTipo.some(s => s.id === C.serv)) C.serv = doTipo[0]?.id || '';
  const s = servico();
  if (!s) return tela(`<h1>${esc(l.nome)}</h1><div class="card">Ainda não há serviços disponíveis.</div>`);
  let h;
  if (C.passo === 1) h = `<div><h1>Oi! Do que vamos cuidar?</h1><div class="mute">${esc(l.nome)}</div></div>
    ${tipos.length > 1 ? `<div class="duo">${tipos.map(t => botao('tipo', t, TIPOS[t] || esc(t), t === C.tipo)).join('')}</div>` : ''}
    <div class="lista">${doTipo.map(x => botao('serv', x.id, `<span>${esc(x.nome)}<small>${x.minutos} min</small></span><span>${brl(x.preco)}</span>`, x.id === C.serv)).join('')}</div>`;
  if (C.passo === 2) {
    const hoje = diaISO();
    h = `<h1>Quando fica bom?</h1><div class="duo">${botao('dia', hoje, 'Hoje', C.dia === hoje)}${botao('dia', mais(hoje, 1), 'Amanhã', C.dia === mais(hoje, 1))}</div>
    <label class="f">Outro dia<input type="date" id="data" min="${hoje}" max="${mais(hoje, 60)}" value="${C.dia}"></label>
    ${C.horas === null ? '<div class="mute">Buscando horários…</div>' : C.horas.length ? `<div class="slots">${C.horas.map(t => botao('hora', t, hora(t), C.hora === t)).join('')}</div>` : '<div class="card mute">Sem horário neste dia. Escolha outro.</div>'}`;
  }
  if (C.passo === 3) h = `<div><h1>Só falta se apresentar</h1><div class="mute">${esc(s.nome)} · ${diaCurto(C.dia)} às ${hora(C.hora)}</div></div>
    <input id="nome" placeholder="Seu nome" aria-label="Seu nome" autocomplete="name" value="${esc(C.nome)}">
    <input id="fone" type="tel" placeholder="WhatsApp com DDD" aria-label="WhatsApp com DDD" autocomplete="tel" value="${esc(C.fone)}">
    <div class="mute">Usamos seu nome e telefone só para cuidar deste horário.</div>`;
  tela(`${C.passo > 1 ? '<button class="voltar" data-a="passo" data-v="-1">‹ Voltar</button>' : ''}<div class="passos">${[1, 2, 3].map(i => `<i class="${i <= C.passo ? 'on' : ''}"></i>`).join('')}</div>${h}`,
    `<div><div class="big">${brl(s.preco)}</div><div class="mute">${s.minutos} min</div></div><button class="go" data-a="${C.passo < 3 ? 'passo' : 'marcar'}" data-v="1" ${C.enviando ? 'disabled' : ''}>${C.passo < 3 ? 'Continuar' : 'Marcar horário'}</button>`);
}
async function buscaHoras() {
  C.horas = null; C.hora = ''; telaCliente();
  const pedido = C.dia + C.serv;
  const r = await pede(db.rpc('horarios_livres', { p_slug: SLUG, p_servico: C.serv, p_dia: C.dia }));
  if (pedido !== C.dia + C.serv) return;
  C.horas = r.map(x => typeof x === 'string' ? x : Object.values(x)[0]); telaCliente();
}

/* ---------- cliente: acompanhar ---------- */
let ultimo = null, querCancelar = false;
async function telaAcompanha() {
  const a = await pede(db.rpc('acompanhar', { p_codigo: CODIGO }));
  if (!a) return tela('<h1>Horário não encontrado</h1><div class="card">Confira se o link está completo.</div>');
  ultimo = a;
  const falta = a.previsao ? Math.ceil((new Date(a.previsao) - Date.now()) / 60000) : 0;
  const titulo = { pedido: 'Pedido enviado', marcado: 'Tá marcadão!', andamento: falta > 0 ? `Faltam ${falta} min` : 'Quase pronto', pronto: 'Pode vir buscar!', entregue: 'Obrigado pela visita!', cancelado: 'Horário cancelado' }[a.status];
  tela(`<section class="card feito"><div class="bola">${a.status === 'pedido' ? '…' : a.status === 'cancelado' ? '×' : '✓'}</div><h1>${titulo}</h1>
    ${a.status === 'pedido' ? '<div>Aguardando a confirmação.</div>' : ''}<div class="big">${diaCurto(a.inicio)} · ${hora(a.inicio)}</div><div class="mute">${esc(a.negocio)} · ${esc(a.servico)} · ${brl(a.preco)}</div></section>
    <div class="mute">Guarde o link desta página para acompanhar.</div>${botao('copiar', location.href, 'Copiar meu link')}
    ${['pedido', 'marcado'].includes(a.status) ? botao('cancelaCliente', '1', querCancelar ? 'Toque de novo para cancelar' : 'Cancelar horário', querCancelar) : ''}`);
}

/* ---------- dono ---------- */
const D = { lojas: [], loja: null, admin: false, aba: 'agenda', filtro: 'hoje', dia: diaISO(), ag: [], serv: [], fechadas: [], aberto: '', pedidos: [], sair: '' };
function telaLogin() {
  tela(`<div><h1>Entrar</h1><div class="mute">Área de quem atende</div></div>
  <form data-form="login" class="card"><input name="email" type="email" required placeholder="E-mail" aria-label="E-mail" autocomplete="username">
  <input name="senha" type="password" required placeholder="Senha" aria-label="Senha" autocomplete="current-password"><button class="go">Entrar</button></form>`);
}
async function carregaLojas() {
  D.admin = await pede(db.rpc('eh_admin'));
  D.lojas = await pede(db.from('negocios').select('*').order('nome'));
  D.loja = D.lojas.find(l => l.id === (D.loja?.id || le('mc-loja'))) || D.lojas[0] || null;
  if (!D.loja) D.aba = 'novo';
  await carrega();
}
async function carrega() {
  const l = D.loja;
  if (!l) return painel();
  const hoje = diaISO();
  const [de, ate] = { hoje: [hoje, hoje], amanha: [mais(hoje, 1), mais(hoje, 1)], sete: [hoje, mais(hoje, 6)], data: [D.dia, D.dia] }[D.filtro];
  const base = () => db.from('agendamentos').select('*').eq('negocio_id', l.id);
  [D.ag, D.pedidos, D.serv, D.fechadas] = await Promise.all([
    pede(base().gte('inicio', de + 'T00:00:00-03:00').lt('inicio', mais(ate, 1) + 'T00:00:00-03:00').order('inicio')),
    pede(base().eq('status', 'pedido').gte('inicio', hoje + 'T00:00:00-03:00').order('inicio')),
    pede(db.from('servicos').select('*').eq('negocio_id', l.id).order('nome')),
    pede(db.from('datas_fechadas').select('*').eq('negocio_id', l.id).gte('dia', hoje).order('dia'))
  ]);
  painel();
}
function cartao(a) {
  const s = D.serv.find(x => x.id === a.servico_id), ab = D.aberto === a.id;
  const acao = { pedido: ['confirma', 'Confirmar'], marcado: ['comeca', 'Começou'], andamento: ['pronto', 'Pronto'], pronto: ['entrega', 'Entregue'] }[a.status];
  const fim = a.comecou_em ? +new Date(a.comecou_em) + (new Date(a.fim) - new Date(a.inicio)) : 0;
  const falta = Math.ceil((fim - Date.now()) / 60000);
  const msg = { pedido: `Oi ${a.cliente_nome}! Recebemos seu pedido.`, marcado: `Oi ${a.cliente_nome}! Tá marcadão: ${diaCurto(a.inicio)} às ${hora(a.inicio)}.`, andamento: `Oi ${a.cliente_nome}! Começamos aqui.`, pronto: `Oi ${a.cliente_nome}! Ficou pronto, pode vir buscar.`, entregue: `Obrigado pela visita, ${a.cliente_nome}!`, cancelado: `Oi ${a.cliente_nome}! Seu horário foi cancelado.` }[a.status];
  const link = new URL('?c=' + a.codigo, location.href).href;
  return `<div class="ag ${a.status === 'pedido' ? 'novo' : ''}"><div class="agl"><button class="abre" data-a="abrir" data-v="${a.id}" aria-expanded="${ab}"><b class="h">${hora(a.inicio)}</b><span class="t"><b>${esc(a.cliente_nome)}</b><small>${D.filtro === 'sete' || a.status === 'pedido' ? diaCurto(a.inicio) + ' · ' : ''}${a.status === 'andamento' ? (falta > 0 ? 'faltam ' + falta + ' min' : 'passou do previsto') : esc(s?.nome)}</small></span></button>
  ${acao ? `<button class="go" data-a="${acao[0]}" data-v="${a.id}">${acao[1]}</button>` : `<span class="tag">${STATUS[a.status]}</span>`}</div>
  ${ab ? `<div class="agc"><div class="mute">${esc(s?.nome)} · ${TIPOS[s?.tipo] || ''} · ${brl(a.preco)} · ${STATUS[a.status]}</div>
    <div class="row">${a.pago_com ? `<span class="tag pronto">pago: ${a.pago_com}</span>` : `<select data-pagar="${a.id}" aria-label="Registrar pagamento"><option value="">Receber…</option><option value="pix">Pix</option><option value="cartao">Cartão</option><option value="dinheiro">Dinheiro</option></select>`}
    <a class="zap" target="_blank" rel="noopener" href="https://wa.me/55${a.cliente_fone}?text=${encodeURIComponent(msg + ' Acompanhe: ' + link)}">WhatsApp</a>
    ${a.status === 'andamento' ? botao('mais', a.id, '+15 min') : ''}${['pedido', 'marcado'].includes(a.status) ? botao('cancela', a.id, D.sair === a.id ? 'Confirmar cancelamento' : a.status === 'pedido' ? 'Recusar' : 'Cancelar', D.sair === a.id) : ''}</div></div>` : ''}</div>`;
}
function abaAgenda() {
  const pend = D.pedidos, lista = D.ag.filter(a => a.status !== 'pedido' && a.status !== 'cancelado');
  const rec = D.ag.filter(a => a.pago_com).reduce((t, a) => t + Number(a.preco), 0);
  return `${pend.length ? `<div class="lista" role="status"><h3>${pend.length === 1 ? 'Chegou um pedido novo' : 'Chegaram ' + pend.length + ' pedidos novos'}</h3>${pend.map(cartao).join('')}</div>` : ''}
  <div><h1>${{ hoje: 'Seu dia', amanha: 'Amanhã', sete: 'Próximos 7 dias', data: diaCurto(D.dia) }[D.filtro]}</h1><div class="mute">${lista.length} horário(s) · ${brl(rec)} recebidos</div></div>
  <div class="duo">${[['hoje', 'Hoje'], ['amanha', 'Amanhã'], ['sete', '7 dias']].map(([k, n]) => botao('filtro', k, n, D.filtro === k)).join('')}</div>
  <label class="f">Escolher data<input type="date" id="diaDono" value="${D.dia}"></label>
  <div class="lista">${lista.map(cartao).join('') || '<div class="card mute">Nenhum horário confirmado.</div>'}</div>`;
}
function abaServicos() {
  const linha = s => `<form data-form="servico" data-id="${s.id || ''}" class="card">
    <input name="nome" required maxlength="60" value="${esc(s.nome)}" placeholder="Nome do serviço" aria-label="Nome do serviço">
    <div class="row"><label class="f">Para<select name="tipo">${Object.entries(TIPOS).map(([k, n]) => `<option value="${k}" ${s.tipo === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label class="f">Preço<input name="preco" type="number" min="0" step="0.01" required value="${s.preco ?? ''}"></label>
    <label class="f">Minutos<input name="minutos" type="number" min="5" max="600" required value="${s.minutos ?? 30}"></label></div>
    <label class="row"><input type="checkbox" name="ativo" ${s.ativo !== false ? 'checked' : ''}> Disponível para o cliente</label><button class="${s.id ? '' : 'go'}">${s.id ? 'Salvar' : 'Adicionar serviço'}</button></form>`;
  return `<h1>Serviços</h1>${D.serv.map(linha).join('')}<h3>Novo</h3>${linha({ tipo: D.serv[0]?.tipo || 'padrao' })}`;
}
function abaLoja() {
  const l = D.loja, link = new URL('?n=' + l.slug, location.href).href;
  return `<h1>Minha loja</h1><section class="card"><h3>Seu link de agendamento</h3><b style="overflow-wrap:anywhere">${esc(link)}</b>${botao('copiar', link, 'Copiar link')}</section>
  <form data-form="loja" class="card"><label class="f">Nome<input name="nome" required value="${esc(l.nome)}"></label>
  <div class="row"><label class="f">Abre<input name="abre" type="time" required value="${l.abre.slice(0, 5)}"></label><label class="f">Fecha<input name="fecha" type="time" required value="${l.fecha.slice(0, 5)}"></label><label class="f">Ao mesmo tempo<input name="vagas" type="number" min="1" max="50" required value="${l.vagas}"></label></div>
  <div class="row">${['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((d, i) => `<label class="row"><input type="checkbox" name="dia" value="${i}" ${l.dias_abertos.includes(i) ? 'checked' : ''}>${d}</label>`).join('')}</div>
  <label class="row"><input type="checkbox" name="auto" ${l.confirma_sozinho ? 'checked' : ''}> Confirmar pedidos automaticamente</label><button class="go">Salvar</button></form>
  <form data-form="fechar" class="card"><h3>Fechar uma data</h3><input type="date" name="dia" required min="${diaISO()}"><button>Fechar este dia</button>
  ${D.fechadas.map(f => `<div class="row between"><span>${diaCurto(f.dia)}</span>${botao('reabre', f.dia, 'Reabrir')}</div>`).join('')}</form>`;
}
function abaNovo() {
  return `<h1>${D.admin ? 'Novo negócio' : 'Quase lá'}</h1>${D.admin ? `<form data-form="novo" class="card"><label class="f">Nome<input name="nome" required maxlength="60"></label>
  <label class="f">Endereço do link (letras, números e hífen)<input name="slug" required pattern="[a-z0-9\\-]{3,40}" placeholder="nome-do-lava-rapido" autocapitalize="off"></label>
  <label class="f">Ramo<select name="ramo">${Object.entries(MODELOS).map(([k, m]) => `<option value="${k}">${m[0]}</option>`).join('')}</select></label><button class="go">Criar</button></form>` : '<div class="card">Seu acesso ainda não está ligado a um negócio. Fale com o suporte.</div>'}`;
}
function painel() {
  const abas = [['agenda', 'Agenda'], ['servicos', 'Serviços'], ['loja', 'Minha loja']];
  if (D.admin) abas.push(['novo', 'Novo']);
  if (!D.loja) D.aba = 'novo';
  const corpo = { agenda: abaAgenda, servicos: abaServicos, loja: abaLoja, novo: abaNovo }[D.aba]();
  tela(`${D.lojas.length > 1 ? `<select id="troca" aria-label="Negócio">${D.lojas.map(l => `<option value="${l.id}" ${l.id === D.loja.id ? 'selected' : ''}>${esc(l.nome)}</option>`).join('')}</select>` : ''}${corpo}${botao('sair', '1', 'Sair da conta')}`,
    D.loja ? `<nav class="abas" style="grid-template-columns:repeat(${abas.length},1fr)">${abas.map(([k, n]) => botao('aba', k, n + (k === 'agenda' && D.pedidos.length ? `<i class="bdg">${D.pedidos.length}</i>` : ''), D.aba === k)).join('')}</nav>` : '');
  document.title = (D.pedidos.length ? `(${D.pedidos.length}) ` : '') + 'Marcadão';
}
const muda = (id, campos) => pede(db.from('agendamentos').update(campos).eq('id', id).select().single());

/* ---------- eventos ---------- */
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-a]'); if (!b) return;
  const a = b.dataset.a, v = b.dataset.v;
  try {
    if (a === 'tema') { const esc_ = document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'); const n = esc_ === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = n; guarda('mc-tema', n); return; }
    if (a === 'copiar') return navigator.clipboard.writeText(v).then(() => toast('Copiado.'), () => toast(v));
    if (a === 'tipo') { C.tipo = v; return telaCliente(); }
    if (a === 'serv') { C.serv = v; return telaCliente(); }
    if (a === 'dia') { C.dia = v; return await buscaHoras(); }
    if (a === 'hora') { C.hora = v; return telaCliente(); }
    if (a === 'passo') {
      if (+v > 0 && C.passo === 2 && !C.hora) return toast('Escolha um horário.');
      C.passo += +v; if (C.passo === 2) return await buscaHoras(); return telaCliente();
    }
    if (a === 'marcar') {
      const fone = C.fone.replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
      if (C.nome.trim().length < 2) return toast('Digite seu nome.');
      if (!/^\d{10,11}$/.test(fone)) return toast('Digite o WhatsApp com DDD.');
      if (C.enviando) return; C.enviando = true; telaCliente();
      try {
        const codigo = await pede(db.rpc('agendar', { p_slug: SLUG, p_servico: C.serv, p_inicio: C.hora, p_nome: C.nome.trim(), p_fone: fone }));
        guarda('mc-nome', C.nome); guarda('mc-fone', C.fone); location.search = '?c=' + codigo;
      } catch (erro) { C.enviando = false; C.passo = 2; await buscaHoras(); }
      return;
    }
    if (a === 'cancelaCliente') { if (!querCancelar) querCancelar = true; else await pede(db.rpc('cancelar', { p_codigo: CODIGO })); return await telaAcompanha(); }
    if (a === 'sair') { await db.auth.signOut(); return location.reload(); }
    if (a === 'aba') { D.aba = v; scrollTo(0, 0); return painel(); }
    if (a === 'abrir') { D.aberto = D.aberto === v ? '' : v; D.sair = ''; return painel(); }
    if (a === 'filtro') { D.filtro = v; return await carrega(); }
    if (a === 'cancela' && D.sair !== v) { D.sair = v; return painel(); }
    if (a === 'reabre') { await pede(db.from('datas_fechadas').delete().eq('negocio_id', D.loja.id).eq('dia', v)); return await carrega(); }
    const ag = [...D.ag, ...D.pedidos].find(x => x.id === v); if (!ag) return;
    b.disabled = true;
    if (a === 'confirma') await muda(v, { status: 'marcado' });
    if (a === 'comeca') await muda(v, { status: 'andamento', comecou_em: new Date().toISOString() });
    if (a === 'mais') await muda(v, { fim: new Date(+new Date(ag.fim) + 900000).toISOString() });
    if (a === 'pronto') await muda(v, { status: 'pronto' });
    if (a === 'entrega') await muda(v, { status: 'entregue' });
    if (a === 'cancela') await muda(v, { status: 'cancelado' });
    await carrega();
  } catch (erro) { console.warn(erro.message); }
});
document.addEventListener('input', e => { if (e.target.id === 'nome') C.nome = e.target.value; if (e.target.id === 'fone') C.fone = e.target.value; });
document.addEventListener('change', async e => {
  const t = e.target;
  try {
    if (t.id === 'data' && t.value) { C.dia = t.value; await buscaHoras(); }
    if (t.id === 'diaDono' && t.value) { D.dia = t.value; D.filtro = 'data'; await carrega(); }
    if (t.id === 'troca') { D.loja = D.lojas.find(l => l.id === t.value); guarda('mc-loja', t.value); await carrega(); }
    if (t.dataset.pagar && t.value) { await muda(t.dataset.pagar, { pago_com: t.value }); await carrega(); }
  } catch (erro) { console.warn(erro.message); }
});
document.addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target, d = new FormData(f), tipo = f.dataset.form;
  try {
    if (tipo === 'login') {
      const { error } = await db.auth.signInWithPassword({ email: d.get('email'), password: d.get('senha') });
      if (error) return toast('E-mail ou senha não conferem.');
      return await carregaLojas();
    }
    if (tipo === 'servico') {
      const s = { nome: d.get('nome').trim(), tipo: d.get('tipo'), preco: +d.get('preco'), minutos: +d.get('minutos'), ativo: d.has('ativo') };
      await pede(f.dataset.id ? db.from('servicos').update(s).eq('id', f.dataset.id).select().single() : db.from('servicos').insert({ ...s, negocio_id: D.loja.id }));
    }
    if (tipo === 'loja') {
      if (d.get('fecha') <= d.get('abre')) return toast('O horário de fechar precisa ser depois do de abrir.');
      await pede(db.from('negocios').update({ nome: d.get('nome').trim(), abre: d.get('abre'), fecha: d.get('fecha'), vagas: +d.get('vagas'), dias_abertos: d.getAll('dia').map(Number), confirma_sozinho: d.has('auto') }).eq('id', D.loja.id).select().single());
      D.lojas = await pede(db.from('negocios').select('*').order('nome')); D.loja = D.lojas.find(l => l.id === D.loja.id);
    }
    if (tipo === 'fechar') await pede(db.from('datas_fechadas').insert({ negocio_id: D.loja.id, dia: d.get('dia') }));
    if (tipo === 'novo') {
      const ramo = d.get('ramo');
      const n = await pede(db.from('negocios').insert({ nome: d.get('nome').trim(), slug: d.get('slug').trim().toLowerCase(), ramo }).select().single());
      await pede(db.from('servicos').insert(MODELOS[ramo][1].map(([nome, t, preco, minutos]) => ({ negocio_id: n.id, nome, tipo: t, preco, minutos }))));
      D.loja = n; guarda('mc-loja', n.id); D.aba = 'loja'; await carregaLojas(); return toast('Negócio criado. Confira os preços em Serviços.');
    }
    toast('Salvo.'); await carrega();
  } catch (erro) { console.warn(erro.message); }
});

(async function () {
  const tema = le('mc-tema'); if (tema) document.documentElement.dataset.theme = tema;
  try {
    if (CODIGO) { await telaAcompanha(); setInterval(() => telaAcompanha().catch(() => {}), 30000); }
    else if (SLUG) {
      C.loja = await pede(db.rpc('vitrine', { p_slug: SLUG }));
      if (C.loja) telaCliente(); else tela('<h1>Negócio não encontrado</h1><div class="card">Confira se o link está certo.</div>');
    } else {
      const { data } = await db.auth.getSession();
      if (data.session) await carregaLojas(); else telaLogin();
      setInterval(() => { if (D.loja && D.aba === 'agenda' && !/INPUT|SELECT/.test(document.activeElement.tagName)) carrega().catch(() => {}); }, 30000);
    }
  } catch (erro) { console.warn(erro.message); tela('<h1>Não deu para carregar</h1><div class="card">Confira a internet e recarregue a página.</div>'); }
})();
