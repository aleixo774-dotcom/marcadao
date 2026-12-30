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
const nomeTipo = k => TIPOS[k] || k || '';
// Só as categorias do ramo do negócio e as que ele já criou.
const servicosDaLoja = () => D.serv.filter(s => !s.excluido);
const tiposDoNegocio = () => [...new Set([...modelo(D.loja.ramo)[1].map(x => x[1]), ...(D.loja.categorias || []), ...servicosDaLoja().map(s => s.tipo)])];
// guarda na loja as categorias criadas, para não sumirem quando nenhum serviço as usa
async function guardaCategorias(lista) {
  if (!D.loja.categorias) return; // banco ainda sem o SQL 09
  await pede(db.from('negocios').update({ categorias: lista }).eq('id', D.loja.id));
  D.loja.categorias = lista;
}
const MODELOS = {
  lava: ['Lava-rápido', [['Lavagem simples', 'moto', 25, 20], ['Completa', 'moto', 40, 35], ['Lavagem simples', 'carro', 40, 30], ['Completa', 'carro', 70, 60], ['Detalhada', 'carro', 150, 120], ['Lavagem simples', 'suv', 55, 40], ['Completa', 'suv', 90, 75]]],
  pet: ['Pet shop', [['Banho', 'pequeno', 45, 40], ['Banho', 'medio', 60, 60], ['Banho', 'grande', 80, 75], ['Banho e tosa', 'pequeno', 75, 70], ['Banho e tosa', 'medio', 100, 90]]],
  barbearia: ['Barbearia', [['Corte', 'padrao', 40, 30], ['Barba', 'padrao', 30, 30], ['Corte e barba', 'padrao', 65, 60]]],
  outro: ['Outro serviço', [['Atendimento', 'padrao', 50, 30]]]
};
// Protocolo: sequência do negócio com 4 dígitos (o código antigo só aparece se o banco ainda não numerar).
const protocolo = (numero, codigo) => numero ? String(numero).padStart(4, '0') : String(codigo).replace(/-/g, '').slice(0, 4).toUpperCase();
const MOTIVOS = { cliente: ['Imprevisto', 'Vou remarcar', 'Marquei errado', 'Outro motivo'], dono: ['Cliente pediu', 'Sem vaga', 'Não compareceu', 'Outro motivo'] };
const escolheMotivo = (quem, atual) => `<div class="motivos">${MOTIVOS[quem].map(m => botao('motivo', m, m, atual === m)).join('')}</div>`;
// Ramos: os quatro fixos e os que o administrador criar. "Outro serviço" fica por último.
let ramosExtras = [];
async function carregaRamos() {
  const { data } = await db.from('ramos').select('nome').order('nome');
  ramosExtras.forEach(n => delete MODELOS[n]);
  ramosExtras = (data || []).map(r => r.nome).filter(n => !MODELOS[n]);
  ramosExtras.forEach(n => MODELOS[n] = [n, [['Atendimento', 'padrao', 50, 30]]]);
}
const modelo = r => MODELOS[r] || MODELOS.outro;
// Escolha em botões: a opção fica marcada na tela, sem lista que abre por cima.
const escolhas = (nome, opcoes, atual) => `<div class="chips">${opcoes.map(([v, r]) => `<label><input type="radio" name="${nome}" value="${esc(v)}" ${v === atual ? 'checked' : ''}><span>${esc(r)}</span></label>`).join('')}</div>`;
const chipsRamo = atual => {
  const chaves = Object.keys(MODELOS).sort((a, b) => (a === 'outro') - (b === 'outro')).concat(atual && !MODELOS[atual] ? [atual] : []);
  // lista em cascata: começa sem escolha, para ninguém enviar o ramo errado sem perceber
  return `<select name="ramo" required aria-label="Ramo"><option value="" ${atual ? '' : 'selected'} disabled>Escolha o ramo</option>${chaves.map(k => `<option value="${esc(k)}" ${k === atual ? 'selected' : ''}>${esc(MODELOS[k]?.[0] || k)}</option>`).join('')}</select>`;
};
// Duração guardada em minutos; na tela vira minutos, horas ou dias.
const UNIDADES = { minutos: 1, horas: 60, dias: 1440 };
const duracao = m => m >= 1440 ? `${+(m / 1440).toFixed(1)} ${m === 1440 ? 'dia' : 'dias'}` : m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? String(m % 60).padStart(2, '0') : ''}` : `${m} min`;
const botao = (a, v, txt, on, cor = '') => `<button type="button" data-a="${a}" data-v="${esc(v)}" class="${on ? 'on ' : ''}${cor}" aria-pressed="${!!on}">${txt}</button>`;
let avisoT;
function toast(t) { const e = $('#toast'); e.textContent = t; e.style.display = 'block'; clearTimeout(avisoT); avisoT = setTimeout(() => e.style.display = 'none', 4000); }
async function pede(consulta) { const { data, error } = await consulta; if (error) { toast(error.code === 'P0001' ? error.message : 'Não deu certo. Confira a internet e tente de novo.'); console.warn(error.message); throw error; } return data; }
const guarda = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
const le = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const janela = (rotulo, conteudo) => `<div class="folhaform" role="dialog" aria-modal="true" aria-label="${rotulo}">${conteudo}</div>`;
const tela = (html, pe = '', dono = false) => {
  const naJanela = $('.folhaform')?.scrollTop;
  const rolado = $('.faixa')?.scrollLeft;
  document.body.className = dono ? 'dono' : ''; $('#app').innerHTML = `<div class="col">${html}</div>${pe ? `<div class="pe"><div>${pe}</div></div>` : ''}`;
  if (rolado && $('.faixa')) $('.faixa').scrollLeft = rolado;
  if (naJanela && $('.folhaform')) $('.folhaform').scrollTop = naJanela;
  // no iPhone, um campo que some na troca de tela não avisa que perdeu o foco
  if (!document.activeElement?.matches('input, textarea')) document.documentElement.classList.remove('digitando');
};

const LEGAL = Object.values(MARCADAO.responsavel || {}).filter(Boolean).length === 3 ? '<div class="legal"><a href="termos.html">Termos de uso</a> · <a href="privacidade.html">Privacidade</a></div>' : '';
// O cliente não vê chamadas para donos. Quem atende entra tocando no slogan do topo.
// Nas telas do cliente, logo e slogan voltam para o início do agendamento da loja; no restante, o slogan é a entrada de quem atende.
const TELA_DE_CLIENTE = !!(SLUG || CODIGO || Q.has('meus') || (Q.has('cidade') && le('mc-meus')));
function inicioDaLoja(slug) { if (TELA_DE_CLIENTE && slug) document.querySelector('.logo').href = '?n=' + encodeURIComponent(slug); }
document.querySelector('.lema')?.addEventListener('click', () => { location.href = TELA_DE_CLIENTE ? document.querySelector('.logo').href : './?entrar'; });
const indicar = (nome, slug) => `<a class="zap" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(`Marco meu horário na ${nome} por aqui: ${new URL('?n=' + slug, location.href).href}`)}">Indicar para um amigo</a>`;
const nomeLoja = n => `<div class="loja-nome"><small>Você está em</small><b>${esc(n)}</b></div>`;
const soDigitos = f => String(f).replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
// Pede o aviso ao dono. Se falhar ou demorar, o cliente segue normalmente.
const avisaDono = codigo => Promise.race([db.functions.invoke('avisar', { body: { codigo } }).catch(() => {}), new Promise(ok => setTimeout(ok, 2500))]);

/* ---------- página da cidade e "quero usar" ---------- */
let lojasCidade = [], buscaCidade = '';
const ramoNome = r => MODELOS[r]?.[0] || r;
// Por ramo, todos com o mesmo tamanho; quem aparece primeiro muda a cada dia.
function rodizio(l) {
  const a = [...l].sort((x, y) => x.nome.localeCompare(y.nome, 'pt-BR')), n = Math.floor(Date.parse(diaISO()) / 86400000) % (a.length || 1);
  return a.slice(n).concat(a.slice(0, n));
}
function listaCidade() {
  const q = buscaCidade.trim().toLowerCase();
  const vistas = lojasCidade.filter(l => `${l.nome} ${ramoNome(l.ramo)} ${l.cidade}`.toLowerCase().includes(q));
  const ramos = [...new Set(vistas.map(l => ramoNome(l.ramo)))].sort((x, y) => x.localeCompare(y, 'pt-BR'));
  return ramos.map(r => `<h3>${esc(r)}</h3>${rodizio(vistas.filter(l => ramoNome(l.ramo) === r)).map(l => `<a class="card loja" href="?n=${esc(l.slug)}&de=cidade"><b>${esc(l.nome)}</b><span class="mute">${esc(l.cidade)}</span></a>`).join('')}`).join('')
    || `<div class="card mute">${lojasCidade.length ? 'Nada com esse nome.' : 'Ainda não há negócios nesta página.'}</div>`;
}
async function telaCidade() {
  lojasCidade = await pede(db.rpc('lista_negocios'));
  tela(`<div><h1>Onde vamos marcar?</h1><div class="mute">Escolha o lugar e veja os horários</div></div>
    ${lojasCidade.length > 5 ? '<input id="busca" type="search" placeholder="Buscar por nome ou tipo" aria-label="Buscar">' : ''}
    <div class="lista" id="lojas">${listaCidade()}</div>${meus().length ? `<a class="meu" href="?meus&n=${encodeURIComponent(le('mc-loja') || '')}">‹ Meus horários</a>${rodapeCliente()}` : '<a class="meu" href="?quero">Tem um negócio? Quero usar o marquey ›</a>'}`);
}
function telaQuero(enviado) {
  if (enviado) return tela('<section class="card feito"><div class="bola">✓</div><h1>Recebemos!</h1><div>Vamos chamar você no WhatsApp.</div></section>');
  tela(`<div><h1>Quero usar o marquey</h1><div class="mute">Preencha e a gente chama você no WhatsApp</div></div>
  <form data-form="quero" class="card">
  <label class="f">Nome do negócio<input name="negocio" required minlength="2" maxlength="60"></label>
  <label class="f">Ramo${chipsRamo()}</label>
  <label class="f" hidden>Qual é o serviço?<input name="ramoOutro" minlength="2" maxlength="29" placeholder="Ex.: Oficina, estética, personal"></label>
  <label class="f">Seu nome<input name="contato" required minlength="2" maxlength="60" autocomplete="name"></label>
  <label class="f">WhatsApp com DDD<input name="fone" type="tel" required autocomplete="tel"></label>
  <label class="f">E-mail (opcional)<input name="email" type="email" maxlength="110" autocomplete="email"></label>
  <label class="f">Cidade<input name="cidade" maxlength="50" value="Batatais"></label>
  <div class="mute">Usamos esses dados só para falar com você sobre o marquey.</div><button class="go">Enviar</button></form>${LEGAL}`);
}

/* ---------- avisos no celular do dono ---------- */
const temAviso = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const bytes = b => Uint8Array.from(atob(b.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
async function preparaAvisos() {
  if (!temAviso()) return;
  try {
    const reg = await navigator.serviceWorker.register('sw.js');
    const sub = await reg.pushManager.getSubscription();
    if (sub && Notification.permission === 'granted') {
      const { error } = await db.from('inscricoes').upsert({ endpoint: sub.endpoint });
      D.avisando = !error;
    }
    if (!D.chavePush) { const { data } = await db.functions.invoke('avisar', { body: { acao: 'chave' } }); D.chavePush = data?.chave || ''; }
  } catch (erro) { console.warn(erro.message); }
}
async function ligaAvisos() {
  if (!D.chavePush) return toast('O aviso ainda não foi configurado no Supabase.');
  if (await Notification.requestPermission() !== 'granted') return toast('Os avisos estão bloqueados. Libere nas configurações do navegador.');
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(D.chavePush) });
    await pede(db.from('inscricoes').upsert({ endpoint: sub.endpoint }));
    D.avisando = true; painel(); toast('Avisos ligados neste aparelho.');
  } catch (erro) { console.warn(erro.message); toast('Não deu para ligar os avisos neste aparelho (' + erro.name + ').'); }
}
function cartaoAvisos() {
  if (D.avisando) return '';
  if (!temAviso()) return '<div class="card mute"><span>Para receber aviso no iPhone, <a class="tuto" href="instalar.html">adicione o marquey à tela de início</a> e abra por lá.</span></div>';
  return `<section class="card avisar"><b>Quer ser avisado quando chegar pedido?</b>${botao('ligaAvisos', '1', 'Ligar avisos neste aparelho', false, 'go')}<a class="tuto centro" href="instalar.html">Como instalar no celular</a></section>`;
}

/* ---------- cliente: agendar ---------- */
const C = { passo: 1, tipo: '', serv: '', dia: diaISO(), hora: '', horas: null, nome: le('mc-nome') || '', fone: le('mc-fone') || '', loja: null, enviando: false };
function servico() { return C.loja.servicos.find(s => s.id === C.serv); }
// Cabeçalho da loja: quem é, se está aberta agora e como chegar.
const agoraHM = () => hora(new Date());
const diaSemana = d => new Date(d + 'T12:00:00-03:00').getDay();
const atende = (l, d) => !l.dias_abertos || (l.dias_abertos.includes(diaSemana(d)) && !(l.fechadas || []).includes(d));
function abertaAgora(l) {
  if (!l.abre) return '';
  const hoje = diaISO(), h = agoraHM(), abre = l.abre.slice(0, 5), fecha = l.fecha.slice(0, 5);
  if (atende(l, hoje) && h >= abre && h < fecha) return `<span class="sit aberto">Aberto agora · até ${fecha}</span>`;
  const prox = [0, 1, 2, 3, 4, 5, 6, 7].map(i => mais(hoje, i)).find((d, i) => atende(l, d) && (i || h < abre));
  return `<span class="sit">Fechado agora${prox ? ` · abre ${prox === hoje ? 'hoje' : prox === mais(hoje, 1) ? 'amanhã' : diaCurto(prox).split(',')[0]} às ${abre}` : ''}</span>`;
}
const contatos = l => !l.fone && !l.endereco ? '' : `<div class="contatos">${l.fone ? `<a class="zap" target="_blank" rel="noopener" href="https://wa.me/55${esc(l.fone)}">WhatsApp</a>` : ''}${l.endereco ? `<a class="zap" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(l.endereco)}">Como chegar</a>` : ''}</div>`;
const capa = l => `<header class="capa">${imagemLoja(l) ? `<img src="${esc(imagemLoja(l))}" alt="">` : `<i aria-hidden="true">${esc([...l.nome.trim()][0] || 'm').toUpperCase()}</i>`}${nomeLoja(l.nome)}${abertaAgora(l)}${l.recado ? `<div class="recado">${esc(l.recado)}</div>` : ''}${l.endereco ? `<div class="end">${esc(l.endereco)}</div>` : ''}${contatos(l)}</header>`;
const PASSOS = ['Serviço', 'Horário', 'Seus dados'];
// Os próximos dias em uma faixa: dia fechado aparece apagado.
function faixaDias(l, sel = C.dia, acao = 'dia') {
  const hoje = diaISO();
  return `<div class="faixa">${Array.from({ length: 14 }, (_, i) => mais(hoje, i)).map((d, i) => `<button type="button" data-a="${acao}" data-v="${d}" class="${sel === d ? 'on' : ''}" aria-pressed="${sel === d}" ${atende(l, d) ? '' : 'disabled'}><small>${i === 0 ? 'Hoje' : i === 1 ? 'Amanhã' : diaCurto(d).split(',')[0]}</small><b>${d.slice(8)}</b><small>${atende(l, d) ? new Date(d + 'T12:00:00-03:00').toLocaleDateString('pt-BR', { timeZone: FUSO, month: 'short' }).replace('.', '') : 'fechado'}</small></button>`).join('')}</div>`;
}
const PARTES = [['Manhã', '00:00', '12:00'], ['Tarde', '12:00', '18:00'], ['Noite', '18:00', '24:00']];
const horarios = (lista = C.horas, sel = C.hora, acao = 'hora') => PARTES.map(([nome, de, ate]) => {
  const t = lista.filter(x => hora(x) >= de && hora(x) < ate);
  return t.length ? `<h3>${nome}</h3><div class="slots">${t.map(x => botao(acao, x, hora(x), sel === x)).join('')}</div>` : '';
}).join('');
// O próximo horário do cliente nesta loja fica no topo, sem precisar procurar.
const cartaoProximo = () => {
  const p = C.proximo;
  return p ? `<a class="card proximo" href="?c=${esc(p.c)}"><small>Seu próximo horário</small><b>${diaCurto(p.inicio)} às ${hora(p.inicio)}</b><span>${esc(p.servico)} · ${STATUS[p.status]} ›</span></a>` : '';
};
async function buscaProximo() {
  const lista = await buscaMeus(meus().slice(0, 8));
  C.proximo = lista.filter(x => x.a.slug === C.loja.slug && ['pedido', 'marcado', 'andamento', 'pronto'].includes(x.a.status) && new Date(x.a.fim || x.a.inicio) > new Date())
    .map(x => ({ c: x.c, ...x.a })).sort((a, b) => new Date(a.inicio) - new Date(b.inicio))[0];
  if (C.proximo && C.passo === 1) telaCliente();
}
const buscaMeus = async lista => (await Promise.all(lista.map(async c => ({ c, a: (await db.rpc('acompanhar', { p_codigo: c })).data })))).filter(x => x.a);
// Linha do tempo do atendimento.
const ETAPAS = [['pedido', 'Pedido'], ['marcado', 'Marcado'], ['andamento', 'Atendendo'], ['pronto', 'Pronto']];
const linhaTempo = status => {
  const n = status === 'entregue' ? 3 : ETAPAS.findIndex(e => e[0] === status);
  return n < 0 ? '' : `<ol class="tempo" aria-label="Andamento">${ETAPAS.map(([, r], i) => `<li class="${i <= n ? 'on' : ''}" ${i === n ? 'aria-current="step"' : ''}>${r}</li>`).join('')}</ol>`;
};
const agendaGoogle = a => {
  const f = d => new Date(d).toISOString().replace(/[-:]|\.\d{3}/g, '');
  return 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(a.servico + ' · ' + a.negocio) + '&dates=' + f(a.inicio) + '/' + f(a.fim || +new Date(a.inicio) + 3600000) + (a.endereco ? '&location=' + encodeURIComponent(a.endereco) : '');
};

function telaCliente() {
  const l = C.loja, tipos = [...new Set(l.servicos.map(s => s.tipo))];
  if (!tipos.includes(C.tipo)) C.tipo = tipos.includes('carro') ? 'carro' : tipos[0];
  const doTipo = l.servicos.filter(s => s.tipo === C.tipo);
  if (!doTipo.some(s => s.id === C.serv)) C.serv = doTipo[0]?.id || '';
  const s = servico();
  if (!s) return tela(`<h1>${esc(l.nome)}</h1><div class="card">Ainda não há serviços disponíveis.</div>`);
  let h;
  if (C.passo === 1) h = `<h2>Do que vamos cuidar?</h2>
    ${tipos.length > 1 ? `<div class="duo">${tipos.map(t => botao('tipo', t, esc(nomeTipo(t)), t === C.tipo)).join('')}</div>` : ''}
    <div class="lista">${doTipo.map(x => botao('serv', x.id, `<span>${esc(x.nome)}<small>${duracao(x.minutos)}</small></span><span>${brl(x.preco)}</span>`, x.id === C.serv)).join('')}</div>`;
  if (C.passo === 2) {
    const hoje = diaISO();
    h = `<h2>Quando fica bom?</h2>${faixaDias(l)}
    <label class="f outro">Mais para frente<input type="date" id="data" min="${hoje}" max="${mais(hoje, 60)}" value="${C.dia}"></label>
    ${C.horas === null ? '<div class="mute">Buscando horários…</div>' : C.horas.length ? horarios() : '<div class="card mute">Sem horário neste dia. Escolha outro.</div>'}`;
  }
  if (C.passo === 3) h = `<h2>Só falta se apresentar</h2>
    <section class="card resumo"><div><span>Serviço</span><b>${esc(s.nome)}</b></div><div><span>Quando</span><b>${diaCurto(C.dia)} às ${hora(C.hora)}</b></div>${s.minutos >= 1440 ? `<div><span>Entrega</span><b>fica pronto ${diaCurto(new Date(+new Date(C.hora) + s.minutos * 60000).toISOString())}</b></div>` : ''}<div><span>Valor</span><b>${brl(s.preco)}</b></div></section>
    <label class="f">Seu nome<input id="nome" autocomplete="name" value="${esc(C.nome)}"></label>
    <label class="f">WhatsApp com DDD<input id="fone" type="tel" autocomplete="tel" value="${esc(C.fone)}"></label>
    <div class="mute">Usamos seu nome e telefone só para cuidar deste horário.</div>${LEGAL}`;
  if (C.passo === 1) h = cartaoProximo() + h + botaoMeus() + pedeLink(l) + indicar(l.nome, l.slug) + chamadaInstalar() + rodapeCliente();
  tela(`${C.passo > 1 ? '<button class="voltar" data-a="passo" data-v="-1">‹ Voltar</button>' : ''}${C.passo === 1 ? capa(l) : nomeLoja(l.nome)}<ol class="passos">${PASSOS.map((r, i) => `<li class="${i < C.passo ? 'on' : ''}" ${i === C.passo - 1 ? 'aria-current="step"' : ''}>${r}</li>`).join('')}</ol>${h}`,
    `<div><div class="big">${brl(s.preco)}</div><div class="mute">${C.passo > 1 && C.hora ? diaCurto(C.dia) + ' · ' + hora(C.hora) : duracao(s.minutos)}</div></div><button class="go" data-a="${C.passo < 3 ? 'passo' : 'marcar'}" data-v="1" ${C.enviando ? 'disabled' : ''}>${C.passo < 3 ? 'Continuar' : 'Marcar horário'}</button>`);
}
async function buscaHoras() {
  C.horas = null; C.hora = ''; telaCliente();
  const pedido = C.dia + C.serv;
  const r = await pede(db.rpc('horarios_livres', { p_slug: C.loja.slug || SLUG, p_servico: C.serv, p_dia: C.dia }));
  if (pedido !== C.dia + C.serv) return;
  C.horas = r.map(x => typeof x === 'string' ? x : Object.values(x)[0]); telaCliente();
}

/* ---------- cliente: meus horários, aparência e tela de início ---------- */
const meus = () => { try { return JSON.parse(le('mc-meus')) || []; } catch (e) { return []; } };
const guardaMeu = c => { if (/^[0-9a-f-]{36}$/i.test(c)) guarda('mc-meus', JSON.stringify([c, ...meus().filter(x => x !== c)].slice(0, 30))); };
const instalado = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const noCelular = () => /Android|iPhone|iPad|iPod/.test(navigator.userAgent);
// A aparência do cliente é a escolhida pelo negócio (ou pelo próprio cliente), nunca a do painel.
let temaLoja = 'claro', corLoja = '';
// Texto claro ou escuro conforme a cor; no tema escuro a cor da loja é clareada para aparecer.
const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
const textoSobre = ([r, g, b]) => r * .299 + g * .587 + b * .114 > 150 ? '#141414' : '#f5f2ec';
function pintaLoja(escuro) {
  const e = document.documentElement.style, meta = document.querySelector('meta[name=theme-color]');
  ['--top', '--toptxt', '--sel', '--selink', '--hi', '--hiink'].forEach(v => e.removeProperty(v));
  if (meta) meta.content = corLoja || '#2b2a4a';
  if (!corLoja) return;
  const c = rgb(corLoja), realce = escuro ? c.map(v => Math.round(v + (255 - v) * .55)) : c, cor = 'rgb(' + realce.join(',') + ')';
  [['--top', corLoja], ['--toptxt', textoSobre(c)], ['--sel', cor], ['--hi', cor], ['--selink', textoSobre(realce)], ['--hiink', textoSobre(realce)]].forEach(([k, v]) => e.setProperty(k, v));
}
function aparencia(doNegocio, cor) {
  temaLoja = doNegocio || temaLoja;
  if (cor !== undefined) corLoja = /^#[0-9a-f]{6}$/.test(cor || '') ? cor : '';
  const escuro = (le('mc-tema-cli') || temaLoja) === 'escuro' || le('mc-tema-cli') === 'dark';
  document.documentElement.dataset.theme = escuro ? 'dark' : 'light';
  pintaLoja(escuro);
}
const imagemLoja = l => /^data:image\/(png|jpeg|webp);base64,/.test(l.logo || '') ? l.logo : '';
const rodapeCliente = () => `<button type="button" class="link" data-a="temaCli" data-v="1">${document.documentElement.dataset.theme === 'dark' ? 'Usar tela clara' : 'Usar tela escura'}</button>${LEGAL}`;
const botaoMeus = () => { const n = meus().length; return n ? `<a class="card meus" href="?meus&n=${encodeURIComponent(SLUG || le('mc-loja') || '')}"><b>Meus horários</b><span>${n} ›</span></a>` : ''; };
async function telaMeus() {
  aparencia(SLUG ? (await db.rpc('vitrine', { p_slug: SLUG })).data?.tema : '');
  const [achados, cidade] = await Promise.all([buscaMeus(meus()), db.rpc('lista_negocios').then(r => r.data || [], () => [])]);
  const lista = achados.sort((x, y) => new Date(x.a.inicio) - new Date(y.a.inicio));
  const vem = x => ['pedido', 'marcado', 'andamento', 'pronto'].includes(x.a.status) && new Date(x.a.fim || x.a.inicio) > new Date();
  const item = ({ c, a }) => `<a class="card loja" href="?c=${esc(c)}"><b>${diaCurto(a.inicio)} · ${hora(a.inicio)}</b><span>${esc(a.negocio)} · ${esc(a.servico)}</span><span class="mute">${STATUS[a.status] || ''}${a.numero ? ' · protocolo ' + protocolo(a.numero, c) : ''}</span></a>`;
  const grupo = (titulo, l) => l.length ? `<h3>${titulo}</h3><div class="lista">${l.map(item).join('')}</div>` : '';
  // cada lugar uma vez, o mais recente primeiro
  const lugares = [...new Map(lista.filter(x => x.a.slug).map(x => [x.a.slug, x.a])).values()].reverse();
  const lugar = a => `<a class="card lugar" href="?n=${esc(a.slug)}">${imagemLoja(a) ? `<img src="${esc(imagemLoja(a))}" alt="">` : `<i aria-hidden="true">${esc([...a.negocio.trim()][0] || 'm').toUpperCase()}</i>`}<b>${esc(a.negocio)}</b><span>Marcar de novo ›</span></a>`;
  const haOutros = cidade.some(l => !lugares.some(a => a.slug === l.slug));
  const proximos = lista.filter(vem), antigos = lista.filter(x => !vem(x)).reverse();
  tela(`<h1>Meus horários</h1>${grupo('Próximos', proximos) || `<div class="card mute">${lista.length ? 'Nenhum horário marcado agora.' : 'Nenhum horário neste aparelho ainda.'}</div>`}
    ${lugares.length ? `<h3>Onde você já marcou</h3><div class="lista">${lugares.map(lugar).join('')}</div>` : ''}
    ${haOutros ? '<a class="zap" href="?cidade">Ver outros lugares da cidade</a>' : ''}
    ${antigos.length ? `<details><summary>Anteriores (${antigos.length})</summary><div class="lista">${antigos.map(item).join('')}</div></details>` : ''}${rodapeCliente()}`);
}
let pedidoInstalar = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); pedidoInstalar = e; });
const chamadaInstalar = () => instalado() || !noCelular() ? '' : `<section class="card instalar"><b>Deixe na tela do seu celular</b><span class="mute">Para marcar de novo e ver seus horários com um toque.</span>${botao('instalar', '1', 'Colocar na tela de início', false, 'go')}</section>`;
function abreInstalar(loja) {
  if ($('#folha')) return;
  // o ícone criado agora abre o agendamento deste negócio e leva junto os horários marcados
  if (loja) history.replaceState(null, '', '?n=' + encodeURIComponent(loja) + '#h=' + meus().join(','));
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const passos = ios ? ['Toque em <b>Compartilhar</b> (quadrado com seta). Se não aparecer, toque antes em <b>•••</b>.', 'Escolha <b>Adicionar à Tela de Início</b>.', 'Toque em <b>Adicionar</b>.']
    : ['Toque nos <b>três pontinhos</b> do navegador.', 'Escolha <b>Instalar app</b> ou <b>Adicionar à tela inicial</b>.', 'Confirme.'];
  document.body.insertAdjacentHTML('beforeend', `<div id="folha" role="dialog" aria-modal="true" aria-label="Colocar na tela de início"><section class="card"><img src="pwa-192.png?v=3" alt="" width="64" height="64"><h3>Coloque na tela de início</h3>
    ${pedidoInstalar ? botao('instalarJa', '1', 'Instalar agora', false, 'go') : `<ol>${passos.map(p => `<li><span>${p}</span></li>`).join('')}</ol>`}${botao('fechaFolha', '1', 'Agora não')}</section></div>`);
}
// Na primeira visita do dia o convite abre sozinho.
function convidaInstalar(loja) {
  if (instalado() || !noCelular() || le('mc-convite') === diaISO()) return;
  guarda('mc-convite', diaISO()); setTimeout(() => abreInstalar(loja), 1200);
}

/* ---------- cliente: acompanhar ---------- */
// Manda o link para o próprio número, para o cliente achar depois numa conversa dele.
function linkNoMeuZap() {
  const fone = soDigitos(le('mc-fone') || ''), texto = 'Meu horário (guarde este link): ' + new URL('?c=' + CODIGO, location.href).href;
  return 'https://wa.me/' + (/^\d{10,11}$/.test(fone) ? '55' + fone : '') + '?text=' + encodeURIComponent(texto);
}
// A loja vê de qual número veio a mensagem: é isso que confirma que o horário é da pessoa.
const pedeLink = l => l.fone ? `<a class="pedelink" target="_blank" rel="noopener" href="https://wa.me/55${esc(l.fone)}?text=${encodeURIComponent('Oi! Pode me mandar o link do meu horário?')}">Não achou seu horário? <b>Peça o link à loja</b></a>` : '';
let querCancelar = false, motivo = '', remarca = null;
const cartaoRemarcar = () => `<section class="card remarca"><h3>Para quando?</h3>${faixaDias(remarca.loja, remarca.dia, 'rdia')}
  ${remarca.horas === null ? '<div class="mute">Buscando horários…</div>' : remarca.horas.length ? horarios(remarca.horas, remarca.hora, 'rhora') : '<div class="mute">Sem horário neste dia. Escolha outro.</div>'}
  ${remarca.hora ? botao('rsalva', '1', `Mudar para ${diaCurto(remarca.dia)} às ${hora(remarca.hora)}`, false, 'go') : ''}${botao('rvolta', '1', 'Manter como está')}</section>`;
async function buscaRemarcar(dia) {
  Object.assign(remarca, { dia, hora: '', horas: null }); await telaAcompanha(true);
  const r = await pede(db.rpc('horarios_para_remarcar', { p_codigo: CODIGO, p_dia: dia }));
  if (!remarca || remarca.dia !== dia) return;
  remarca.horas = r.map(x => typeof x === 'string' ? x : Object.values(x)[0]); await telaAcompanha(true);
}
let ultimoHorario = null;
async function telaAcompanha(semBuscar) {
  const a = semBuscar && ultimoHorario || (ultimoHorario = await pede(db.rpc('acompanhar', { p_codigo: CODIGO })));
  if (!a) return tela('<h1>Horário não encontrado</h1><div class="card">Confira se o link está completo.</div>');
  aparencia(a.tema, a.cor); guardaMeu(CODIGO); if (a.slug) { guarda('mc-loja', a.slug); inicioDaLoja(a.slug); }
  const falta = a.previsao ? Math.ceil((new Date(a.previsao) - Date.now()) / 60000) : 0;
  const titulo = { pedido: 'Pedido enviado', marcado: 'Tá marcado!', andamento: falta > 0 ? `Faltam ${duracao(falta)}` : 'Quase pronto', pronto: 'Pode vir buscar!', entregue: 'Obrigado pela visita!', cancelado: 'Horário cancelado' }[a.status];
  tela(`${imagemLoja(a) ? `<img class="logoloja" src="${esc(imagemLoja(a))}" alt="">` : ''}${nomeLoja(a.negocio)}${linhaTempo(a.status)}<section class="card feito"><div class="bola">${a.status === 'pedido' ? '…' : a.status === 'cancelado' ? '×' : '✓'}</div><h1>${titulo}</h1>
    ${a.status === 'pedido' ? '<div>Aguardando a confirmação.</div>' : ''}<div class="big">${diaCurto(a.inicio)} · ${hora(a.inicio)}</div><div class="mute">${esc(a.servico)} · ${brl(a.preco)}</div>
    ${a.status === 'cancelado' ? (a.motivo ? `<div>Motivo: ${esc(a.motivo)}</div>` : '') : a.status === 'entregue' ? '' : `<div class="proto"><small>Protocolo</small><b>${protocolo(a.numero, CODIGO)}</b><small>Mostre na chegada</small></div>`}</section>
    ${!['pedido', 'marcado'].includes(a.status) || querCancelar || new Date(a.inicio) <= new Date() ? '' : botao('remarcar', '1', 'Remarcar', false, 'go') + (remarca ? janela('Remarcar', cartaoRemarcar()) : '')}
    ${['pedido', 'marcado'].includes(a.status) ? `<a class="zap" target="_blank" rel="noopener" href="${esc(agendaGoogle(a))}">Lembrar no meu calendário</a>` : ''}${contatos(a)}
    ${a.slug ? `<a class="zap" href="?n=${esc(a.slug)}">${['entregue', 'cancelado'].includes(a.status) ? 'Marcar de novo' : 'Marcar outro horário'}</a>` : ''}
    <a class="zap" target="_blank" rel="noopener" href="${esc(linkNoMeuZap())}">Guardar no meu WhatsApp</a>${botao('copiar', new URL('?c=' + CODIGO, location.href).href, 'Copiar meu link')}${a.slug ? indicar(a.negocio, a.slug) : ''}${botaoMeus()}${chamadaInstalar()}
    ${!['pedido', 'marcado'].includes(a.status) ? '' : botao('querCancelar', '1', 'Cancelar horário') + (querCancelar ? janela('Cancelar horário', `<section class="card"><h3>Por que vai cancelar?</h3><div class="mute">${diaCurto(a.inicio)} às ${hora(a.inicio)}</div>${escolheMotivo('cliente', motivo)}
      ${botao('cancelaCliente', '1', 'Confirmar cancelamento', false, 'perigo')}${botao('voltaCancelar', '1', 'Manter meu horário')}</section>`) : '')}${rodapeCliente()}`);
  if (!querCancelar && !remarca) convidaInstalar(a.slug);
}

/* ---------- dono ---------- */
const D = { lojas: [], loja: null, admin: false, aba: 'agenda', filtro: 'hoje', dia: diaISO(), ag: [], serv: [], fechadas: [], acesso: null, amanha: [], periodo: 'mes', res: [], mens: null, avisando: false, chavePush: '', leads: [], lead: null, aberto: '', pedidos: [], sair: '', motivo: '', avisos: [] };
function telaLogin() {
  tela(`<div><h1>Entrar</h1><div class="mute">Área de quem atende</div></div>
  <form data-form="login" class="card"><input name="email" type="email" required placeholder="E-mail" aria-label="E-mail" autocomplete="username">
  <input name="senha" type="password" required placeholder="Senha" aria-label="Senha" autocomplete="current-password"><button class="go">Entrar</button></form><a class="meu" href="?quero">Ainda não usa? Quero o marquey ›</a>`);
}
async function carregaLojas() {
  D.admin = await pede(db.rpc('eh_admin'));
  D.lojas = await pede(db.from('negocios').select('*').order('nome'));
  D.loja = D.lojas.find(l => l.id === (D.loja?.id || le('mc-loja'))) || D.lojas[0] || null;
  if (!D.loja) D.aba = 'novo';
  await preparaAvisos();
  await carrega();
}
async function carregaLeads() {
  if (!D.admin) return;
  const { data } = await db.from('interessados').select('*').eq('situacao', 'novo').order('criado_em');
  D.leads = data || [];
}
// Busca tudo de uma vez. Se outra busca começar no meio, a resposta antiga é descartada.
let vez = 0;
async function carrega() {
  const minha = ++vez, l = D.loja;
  if (!l) { await carregaLeads(); await carregaMensalidades(); return painel(); }
  aoVivo(l.id);
  const hoje = diaISO(), filtro = D.filtro;
  const [de, ate] = { hoje: [hoje, hoje], amanha: [mais(hoje, 1), mais(hoje, 1)], sete: [hoje, mais(hoje, 6)], data: [D.dia, D.dia] }[filtro];
  const base = () => db.from('agendamentos').select('*').eq('negocio_id', l.id);
  const [ag, pedidos, serv, fechadas, atrasados, avisos, amanha] = await Promise.all([
    pede(base().gte('inicio', de + 'T00:00:00-03:00').lt('inicio', mais(ate, 1) + 'T00:00:00-03:00').order('inicio')),
    pede(base().eq('status', 'pedido').gte('inicio', hoje + 'T00:00:00-03:00').order('inicio')),
    pede(db.from('servicos').select('*').eq('negocio_id', l.id).order('nome')),
    pede(db.from('datas_fechadas').select('*').eq('negocio_id', l.id).gte('dia', hoje).order('dia')),
    filtro === 'hoje' ? pede(base().in('status', ['andamento', 'pronto']).lt('inicio', hoje + 'T00:00:00-03:00').order('inicio')) : [],
    // Se o banco ainda não tiver as colunas de cancelamento, o painel segue funcionando sem os avisos.
    base().eq('status', 'cancelado').eq('cancelado_por', 'cliente').eq('cancel_visto', false).gte('inicio', hoje + 'T00:00:00-03:00').order('inicio').then(r => r.data || []),
    pede(base().eq('status', 'marcado').gte('inicio', mais(hoje, 1) + 'T00:00:00-03:00').lt('inicio', mais(hoje, 2) + 'T00:00:00-03:00')),
    carregaLeads(), carregaMensalidades(), D.aba === 'resultados' ? carregaResultados() : null,
  ]);
  const ocupam = filtro === 'sete' ? [] : await pede(base().lt('inicio', mais(de, 1) + 'T00:00:00-03:00').gt('fim', de + 'T00:00:00-03:00').order('inicio'));
  if (D.busca) await procuraCliente();
  if (minha !== vez) return;
  Object.assign(D, { ag: [...atrasados, ...ag], ocupam: ocupam.filter(a => !['cancelado', 'entregue'].includes(a.status)), pedidos, serv, fechadas, avisos, amanha, buscando: false });
  painel();
}
// Pedido novo aparece na hora (tempo real do banco); a busca periódica fica de reserva.
let canal = null, canalLoja = '';
function aoVivo(id) {
  if (canalLoja === id || !db.channel) return;
  if (canal) db.removeChannel(canal);
  canalLoja = id;
  canal = db.channel('agenda-' + id).on('postgres_changes', { event: '*', schema: 'public', table: 'agendamentos', filter: 'negocio_id=eq.' + id }, () => recarrega()).subscribe();
}
function cartao(a) {
  const s = D.serv.find(x => x.id === a.servico_id), ab = D.aberto === a.id;
  const acao = { pedido: ['confirma', 'Confirmar'], marcado: ['comeca', 'Começou'], andamento: ['pronto', 'Pronto'], pronto: ['entrega', 'Entregue'] }[a.status];
  const fim = a.comecou_em ? +new Date(a.comecou_em) + (new Date(a.fim) - new Date(a.inicio)) : 0;
  const falta = Math.ceil((fim - Date.now()) / 60000);
  const msg = { pedido: `Oi ${a.cliente_nome}! Recebemos seu pedido.`, marcado: `Oi ${a.cliente_nome}! Tá marcado: ${diaCurto(a.inicio)} às ${hora(a.inicio)}.`, andamento: `Oi ${a.cliente_nome}! Começamos aqui.`, pronto: `Oi ${a.cliente_nome}! Ficou pronto, pode vir buscar.`, entregue: `Obrigado pela visita, ${a.cliente_nome}!`, cancelado: `Oi ${a.cliente_nome}! Seu horário de ${diaCurto(a.inicio)} às ${hora(a.inicio)} foi cancelado${a.cancelado_por === 'dono' && a.motivo_cancelamento ? ' (' + a.motivo_cancelamento + ')' : ''}.` }[a.status];
  const link = new URL('?c=' + a.codigo, location.href).href;
  return `<div class="ag ${a.status === 'pedido' ? 'novo' : ''}"><div class="agl"><button class="abre" data-a="abrir" data-v="${a.id}" aria-expanded="${ab}"><b class="h">${hora(a.inicio)}</b><span class="t"><b>${esc(a.cliente_nome)}</b><small><span class="cod">${protocolo(a.numero, a.codigo)}</span> · ${D.filtro === 'sete' || a.status === 'pedido' || diaISO(new Date(a.inicio)) < diaISO() ? diaCurto(a.inicio) + ' · ' : ''}${a.status === 'andamento' ? (falta > 0 ? 'faltam ' + duracao(falta) : 'passou do previsto') : esc(s?.nome)}</small></span></button>
  ${acao ? `<button class="go" data-a="${acao[0]}" data-v="${a.id}">${acao[1]}</button>` : a.status === 'cancelado' && a.cancelado_por === 'cliente' && !a.cancel_visto ? `<button data-a="visto" data-v="${a.id}">Ok, vi</button>` : `<span class="tag">${STATUS[a.status]}</span>`}</div>
  ${a.cliente_fone && a.status === 'marcado' && diaISO(new Date(a.inicio)) === mais(diaISO(), 1) ? `<div class="lembra"><a data-a="lembrei" data-v="${a.id}" target="_blank" rel="noopener" href="https://wa.me/55${a.cliente_fone}?text=${encodeURIComponent(`Oi ${a.cliente_nome}! Lembrando do seu horário amanhã às ${hora(a.inicio)} na ${D.loja.nome}. Acompanhe: ${new URL('?c=' + a.codigo, location.href).href}`)}">${le('mc-lembrei-' + a.id) ? 'Lembrete enviado ✓ (enviar de novo)' : 'Lembrar no WhatsApp'}</a></div>` : ''}
  ${a.remarcado_de && ['pedido', 'marcado'].includes(a.status) ? `<div class="motivo">Cliente remarcou: era ${diaCurto(a.remarcado_de)} às ${hora(a.remarcado_de)}</div>` : ''}
  ${a.status === 'cancelado' ? `<div class="motivo">${a.cancelado_por === 'cliente' ? 'Cliente cancelou' : 'Cancelado por você'}${a.motivo_cancelamento ? ': ' + esc(a.motivo_cancelamento) : ''}</div>` : ''}
  ${ab ? `<div class="agc"><div class="mute">${esc(s?.nome)} · ${esc(nomeTipo(s?.tipo))} · ${brl(a.preco)} · ${STATUS[a.status]}</div>
    ${a.status === 'cancelado' ? '' : `<div class="row">${a.pago_com ? `<span class="tag pronto">pago: ${a.pago_com}</span>` : `<select data-pagar="${a.id}" aria-label="Registrar pagamento"><option value="">Receber…</option><option value="pix">Pix</option><option value="cartao">Cartão</option><option value="dinheiro">Dinheiro</option></select>`}</div>`}<div class="row">
    ${a.cliente_fone ? `<a class="zap" target="_blank" rel="noopener" href="https://wa.me/55${a.cliente_fone}?text=${encodeURIComponent(msg + ' Acompanhe: ' + link)}">WhatsApp</a>` : ''}
    ${a.status === 'andamento' ? botao('mais', a.id, '+15 min') : ''}${['pedido', 'marcado'].includes(a.status) && D.sair !== a.id ? botao('querCancela', a.id, a.status === 'pedido' ? 'Recusar' : 'Cancelar') : ''}</div>
    ${D.sair === a.id ? janela('Motivo do cancelamento', `<section class="card"><h3>Qual o motivo?</h3><div class="mute">${esc(a.cliente_nome)} · ${diaCurto(a.inicio)} às ${hora(a.inicio)}</div>${escolheMotivo('dono', D.motivo)}${botao('cancela', a.id, 'Confirmar cancelamento', false, 'perigo')}${botao('querCancela', '', 'Voltar')}</section>`) : ''}</div>` : ''}</div>`;
}
// O dia em ordem de hora: atendimentos, pedidos à espera e os espaços livres para encaixar.
const minutosDe = (t, dia) => Math.round((new Date(t) - new Date(dia + 'T00:00:00-03:00')) / 60000);
const relogio = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
function livres(dia) {
  const l = D.loja, hm = t => +t.slice(0, 2) * 60 + +t.slice(3, 5);
  if (dia < diaISO() || !atende({ dias_abertos: l.dias_abertos, fechadas: D.fechadas.map(f => f.dia) }, dia)) return [];
  const agora = dia === diaISO() ? Math.ceil(minutosDe(new Date(), dia) / 5) * 5 : 0;
  const de = Math.max(hm(l.abre), agora), ate = hm(l.fecha);
  const usos = D.ocupam.map(a => [minutosDe(a.inicio, dia), minutosDe(a.fim, dia)]);
  const cortes = [...new Set([de, ate, ...usos.flat().filter(m => m > de && m < ate)])].sort((a, b) => a - b);
  const r = [];
  for (let i = 0; i < cortes.length - 1; i++) {
    const [x, y] = [cortes[i], cortes[i + 1]], vagas = l.vagas - usos.filter(([u, v]) => u <= x && v >= y).length;
    if (vagas <= 0) continue;
    const ult = r[r.length - 1];
    if (ult && ult.ate === x) { ult.ate = y; ult.vagas = Math.min(ult.vagas, vagas); } else r.push({ de: x, ate: y, vagas });
  }
  return r.filter(x => x.ate - x.de >= 15);
}
function formEncaixe(dia, de) {
  const ativos = D.serv.filter(s => s.ativo);
  if (!ativos.length) return '<div class="card mute">Cadastre um serviço para encaixar.</div>';
  // janela própria, presa no alto: o teclado do celular não cobre nem bagunça o que está sendo preenchido
  return `<div class="folhaform" role="dialog" aria-modal="true" aria-label="Encaixar cliente"><form data-form="encaixe" data-dia="${dia}" class="card"><h3>Encaixar cliente</h3>
    <label class="f">Nome<input name="nome" required minlength="2" maxlength="80" autocomplete="off"></label>
    <label class="f">Serviço<select name="servico">${ativos.map(s => `<option value="${s.id}">${esc(s.nome)}${s.tipo === 'padrao' ? '' : ' · ' + esc(nomeTipo(s.tipo))} · ${duracao(s.minutos)}</option>`).join('')}</select></label>
    <div class="par"><label class="f">Começa às<input type="time" name="hora" required value="${relogio(de)}"></label>
    <label class="f">WhatsApp (opcional)<input name="fone" type="tel" autocomplete="off"></label></div>
    <div class="par">${botao('encaixe', '', 'Cancelar')}<button class="go">Encaixar</button></div></form></div>`;
}
function linhaDoDia(dia, lista) {
  const itens = lista.map(a => ({ m: minutosDe(a.inicio, dia), h: cartao(a) }));
  const vistos = new Set([...lista, ...D.pedidos].map(a => a.id));
  D.pedidos.filter(a => diaISO(new Date(a.inicio)) === dia).forEach(a => itens.push({ m: minutosDe(a.inicio, dia), h: `<div class="vago espera"><b>${hora(a.inicio)}</b><span>${esc(a.cliente_nome)} · aguardando você confirmar</span></div>` }));
  D.ocupam.filter(a => !vistos.has(a.id) && a.status !== 'pedido').forEach(a => itens.push({ m: -1, h: cartao(a) }));
  const vagos = livres(dia);
  vagos.forEach(v => itens.push({ m: v.de, h: (D.encaixe === v.de ? formEncaixe(dia, v.de) : '') + `<button type="button" class="vago" data-a="encaixe" data-v="${v.de}"><b>${relogio(v.de)}</b><span>Livre até ${relogio(v.ate)}${D.loja.vagas > 1 ? ` · ${v.vagas} ${v.vagas === 1 ? 'vaga' : 'vagas'}` : ''}</span><em>+ Encaixar</em></button>` }));
  if (dia === diaISO()) itens.push({ m: minutosDe(new Date(), dia), h: `<div class="agora"><span>Agora ${hora(new Date())}</span></div>` });
  const fechado = !atende({ dias_abertos: D.loja.dias_abertos, fechadas: D.fechadas.map(f => f.dia) }, dia);
  const vazio = D.buscando ? '<div class="card mute">Carregando…</div>' : fechado && !itens.length ? '<div class="card mute">Fechado neste dia.</div>' : '';
  return vazio || `<div class="dia">${itens.sort((a, b) => a.m - b.m).map(x => x.h).join('')}</div>`;
}

const caixaBusca = () => `<input type="search" id="achaCliente" placeholder="Buscar cliente por nome ou WhatsApp" aria-label="Buscar cliente" autocomplete="off" value="${esc(D.busca || '')}">`;
const listaAchados = () => !D.achados ? '' : D.achados.length ? D.achados.map(cartao).join('') : '<div class="card mute">Nenhum horário de hoje em diante para essa busca.</div>';
async function procuraCliente() {
  const q = (D.busca || '').replace(/[^\p{L}\p{N} ]/gu, '').trim(), numeros = q.replace(/ /g, '');
  const porFone = /^\d+$/.test(numeros);
  if (q.length < (porFone ? 4 : 2)) { D.achados = null; return; }
  const pedida = D.busca, loja = D.loja.id;
  const r = await pede(db.from('agendamentos').select('*').eq('negocio_id', loja).neq('status', 'cancelado').gte('inicio', diaISO() + 'T00:00:00-03:00')
    .ilike(porFone ? 'cliente_fone' : 'cliente_nome', '%' + (porFone ? soDigitos(numeros) : q) + '%').order('inicio').limit(20));
  if (pedida === D.busca && loja === D.loja.id) D.achados = r;
}
function abaAgenda() {
  const pend = D.pedidos, lista = D.ag.filter(a => a.status !== 'pedido' && a.status !== 'cancelado');
  const canc = D.ag.filter(a => a.status === 'cancelado' && !D.avisos.some(x => x.id === a.id));
  const rec = D.ag.filter(a => a.pago_com && a.status !== 'cancelado').reduce((t, a) => t + Number(a.preco), 0);
  const lembrar = D.amanha.filter(a => a.cliente_fone && !le('mc-lembrei-' + a.id)).length;
  return `${cartaoAvisos()}${lembrar && D.filtro !== 'amanha' ? `<section class="card avisar"><b>${lembrar === 1 ? 'Amanhã tem 1 cliente para lembrar' : 'Amanhã tem ' + lembrar + ' clientes para lembrar'}</b>${botao('filtro', 'amanha', 'Ver amanhã')}</section>` : ''}${D.avisos.length ? `<div class="lista" role="status"><h3>${D.avisos.length === 1 ? 'Um cliente cancelou' : D.avisos.length + ' clientes cancelaram'}</h3><div class="cartoes">${D.avisos.map(cartao).join('')}</div></div>` : ''}
  ${pend.length ? `<div class="lista" role="status"><h3>${pend.length === 1 ? 'Chegou um pedido novo' : 'Chegaram ' + pend.length + ' pedidos novos'}</h3><div class="cartoes">${pend.map(cartao).join('')}</div></div>` : ''}
  <div><h1>${{ hoje: 'Seu dia', amanha: 'Amanhã', sete: 'Próximos 7 dias', data: diaCurto(D.dia) }[D.filtro]}</h1><div class="mute">${lista.length} ${lista.length === 1 ? 'horário' : 'horários'} · ${brl(rec)} recebidos</div></div>
  ${caixaBusca()}<div class="cartoes" id="achados">${listaAchados()}</div>
  <div class="filtros">${[['hoje', 'Hoje'], ['amanha', 'Amanhã'], ['sete', '7 dias'], ['data', 'Outra data']].map(([k, n]) => botao('filtro', k, n, D.filtro === k)).join('')}</div>
  ${D.filtro === 'data' ? `<input type="date" id="diaDono" aria-label="Escolher data" value="${D.dia}">` : ''}
  ${D.filtro === 'sete' || !D.ocupam ? `<div class="cartoes">${lista.map(cartao).join('') || `<div class="card mute">${D.buscando ? 'Carregando…' : 'Nada confirmado por aqui ainda.'}</div>`}</div>` : linhaDoDia({ hoje: diaISO(), amanha: mais(diaISO(), 1), data: D.dia }[D.filtro], lista)}
  ${canc.length ? `<details ${canc.some(a => a.id === D.aberto) ? 'open' : ''}><summary>Cancelados (${canc.length})</summary><div class="cartoes">${canc.map(cartao).join('')}</div></details>` : ''}`;
}
const unidade = m => m >= 1440 && m % 1440 === 0 ? 'dias' : m >= 60 && m % 30 === 0 ? 'horas' : 'minutos';
const PERIODOS = { sete: 'Últimos 7 dias', mes: 'Este mês', passado: 'Mês passado' };
async function carregaResultados() {
  const hoje = diaISO(), mes = hoje.slice(0, 8) + '01';
  const [de, ate] = { sete: [mais(hoje, -6), mais(hoje, 1)], mes: [mes, mais(mes, 31).slice(0, 8) + '01'], passado: [mais(mes, -1).slice(0, 8) + '01', mes] }[D.periodo];
  D.res = await pede(db.from('agendamentos').select('*').eq('negocio_id', D.loja.id).gte('inicio', de + 'T00:00:00-03:00').lt('inicio', ate + 'T00:00:00-03:00'));
}
const soma = l => l.reduce((t, a) => t + Number(a.preco), 0);
function barras(titulo, linhas) {
  if (!linhas.length) return '';
  const maior = Math.max(...linhas.map(x => x[1]), 1);
  return `<section class="card"><h3>${titulo}</h3>${linhas.sort((a, b) => b[1] - a[1]).map(([nome, v, extra]) => `<div><div class="row between"><span>${esc(nome)}</span><b>${brl(v)}${extra ? ` <small class="mute">${extra}</small>` : ''}</b></div><div class="bar"><i style="width:${Math.round(v / maior * 100)}%"></i></div></div>`).join('')}</section>`;
}
function cartaoCidade() {
  const vindos = D.res.filter(a => a.origem && a.status !== 'cancelado'), novos = vindos.filter(a => a.origem === 'cidade_novo');
  return `<section class="card cidade"><h3>Vieram pela página da cidade</h3><div class="doisnum"><div><b>${vindos.length}</b><span>${vindos.length === 1 ? 'agendamento' : 'agendamentos'}</span></div><div><b>${novos.length}</b><span>${novos.length === 1 ? 'cliente novo' : 'clientes novos'}</span></div><div><b>${brl(soma(vindos))}</b><span>em serviços</span></div></div>
    <div class="mute">${D.loja.na_lista === false ? 'Sua loja está fora da página da cidade. Ligue em Minha loja.' : 'Cliente que o marquey trouxe até você.'}</div></section>`;
}
function abaResultados() {
  const todos = D.res, pagos = todos.filter(a => a.pago_com && a.status !== 'cancelado');
  const feitos = todos.filter(a => ['pronto', 'entregue'].includes(a.status) || (a.pago_com && a.status !== 'cancelado'));
  const falta = feitos.filter(a => !a.pago_com), canc = todos.filter(a => a.status === 'cancelado');
  const porServico = {}, porForma = {};
  pagos.forEach(a => {
    const nome = D.serv.find(x => x.id === a.servico_id)?.nome || 'Serviço';
    (porServico[nome] ||= [0, 0])[0] += Number(a.preco); porServico[nome][1]++;
    porForma[a.pago_com] = (porForma[a.pago_com] || 0) + Number(a.preco);
  });
  const numero = (v, r) => `<section class="card"><div class="big">${v}</div><div class="mute">${r}</div></section>`;
  return `<h1>Resultados</h1><div class="filtros tresf">${Object.entries(PERIODOS).map(([k, n]) => botao('periodo', k, n, D.periodo === k)).join('')}</div>
  <section class="card destaque"><div class="mute">Recebido</div><div class="big">${brl(soma(pagos))}</div></section>
  ${cartaoCidade()}
  <div class="stats">${numero(feitos.length, 'atendimentos')}${numero(brl(pagos.length ? Math.round(soma(pagos) / pagos.length) : 0), 'média por cliente')}${numero(brl(soma(falta)), 'falta receber')}${numero(canc.length, 'cancelados')}</div>
  <div class="cartoes">${barras('Por serviço', Object.entries(porServico).map(([n, [v, q]]) => [n, v, q + 'x']))}${barras('Como pagaram', Object.entries(porForma).map(([n, v]) => [{ pix: 'Pix', cartao: 'Cartão', dinheiro: 'Dinheiro' }[n] || n, v]))}</div>
  ${pagos.length ? '' : '<div class="card mute">Os valores aparecem quando você toca em "Receber" no atendimento.</div>'}`;
}

/* ---------- mensalidades (só administrador) ---------- */
const situacao = m => !m?.pago_ate ? 'sem pagamento' : m.pago_ate < diaISO() ? 'vencida' : 'em dia';
const dataBR = d => d.split('-').reverse().join('/');
const maisUmMes = d => { const [a, m, dia] = d.split('-').map(Number); const ult = new Date(Date.UTC(a, m + 1, 0)).getUTCDate(); return new Date(Date.UTC(a, m, Math.min(dia, ult))).toISOString().slice(0, 10); };
async function carregaMensalidades() {
  if (!D.admin) return;
  const { data } = await db.from('mensalidades').select('*');
  D.mens = data ? Object.fromEntries(data.map(m => [m.negocio_id, m])) : null;
}
function cartaoMensalidade() {
  if (!D.admin || !D.mens) return '';
  const m = D.mens[D.loja.id] || { valor: 59 };
  return `<form data-form="mensalidade" class="card"><div class="row between"><h3>Mensalidade</h3><span class="tag ${situacao(m) === 'em dia' ? 'pronto' : 'atraso'}">${situacao(m)}</span></div>
    <div class="row junto metade"><label class="f">Valor<input name="valor" type="number" min="0" step="0.01" required value="${m.valor}"></label><label class="f">Pago até<input name="pago_ate" type="date" value="${m.pago_ate || ''}"></label></div>
    <label class="f">WhatsApp do dono<input name="fone" type="tel" value="${esc(m.fone)}"></label>
    <div class="row">${botao('recebi', '1', 'Recebi +1 mês', false, 'go')}<button>Salvar</button></div></form>`;
}
function listaMensalidades() {
  if (!D.admin || !D.mens || !D.lojas.length) return '';
  const total = D.lojas.reduce((t, l) => t + (situacao(D.mens[l.id]) === 'em dia' ? Number(D.mens[l.id].valor) : 0), 0);
  return `<section class="card"><div class="row between"><h3>Mensalidades</h3><b>${brl(total)} em dia</b></div>${D.lojas.map(l => {
    const m = D.mens[l.id], st = situacao(m);
    const texto = `Oi! Passando para lembrar da mensalidade do marquey (${l.nome}), ${brl(m?.valor ?? 59)}.`;
    return `<div class="row between linha-m"><span><b>${esc(l.nome)}</b><br><small class="mute">${st}${m?.pago_ate ? ' · até ' + dataBR(m.pago_ate) : ''}</small></span>${st !== 'em dia' && m?.fone ? `<a class="zap" target="_blank" rel="noopener" href="https://wa.me/55${m.fone}?text=${encodeURIComponent(texto)}">Cobrar</a>` : ''}</div>`;
  }).join('')}</section>`;
}

/* ---------- cartaz com QR code (para o balcão) ---------- */
async function telaCartaz(slug) {
  const loja = await pede(db.rpc('vitrine', { p_slug: slug }));
  if (!loja) return tela('<h1>Negócio não encontrado</h1>');
  const link = new URL('?n=' + slug, location.href).href, q = qrcode(0, 'M');
  q.addData(link); q.make();
  tela(`<section class="card cartaz"><h1>${esc(loja.nome)}</h1><div class="big">Marque seu horário</div><div class="qr">${q.createSvgTag({ cellSize: 6, margin: 12, scalable: true })}</div>
    <div>Aponte a câmera do celular</div><div class="mute url">${esc(link)}</div><div class="marca">Marquey, tá <em>marcado.</em></div></section>${botao('imprimir', '1', 'Imprimir', false, 'go')}`);
}

function abaServicos() {
  const linha = s => `<form data-form="servico" data-id="${s.id || ''}" class="card"><h3>${s.id ? 'Editar serviço' : 'Novo serviço'}</h3>
    <input name="nome" required maxlength="60" value="${esc(s.nome)}" placeholder="Nome do serviço" aria-label="Nome do serviço">
    <div class="f">Para${escolhas('tipo', [...tiposDoNegocio().map(k => [k, nomeTipo(k)]), ['__novo', '+ Nova']], s.tipo)}</div>
    <label class="f" hidden>Nome da nova categoria<input name="tipoNovo" maxlength="24" placeholder="Ex.: Caminhão"></label>
    <div class="row junto par"><label class="f">Preço<input name="preco" type="number" min="0" step="0.01" required value="${s.preco ?? ''}"></label>
    <label class="f">Duração<span class="junto"><input name="tempo" type="number" min="0.5" step="any" required value="${+((s.minutos ?? 30) / UNIDADES[unidade(s.minutos ?? 30)]).toFixed(2)}" aria-label="Duração">
    <select name="unidade" aria-label="Unidade">${Object.keys(UNIDADES).map(u => `<option ${unidade(s.minutos ?? 30) === u ? 'selected' : ''}>${u}</option>`).join('')}</select></span></label></div>
    <label class="row"><input type="checkbox" name="ativo" ${s.ativo !== false ? 'checked' : ''}> Disponível para o cliente</label><div class="par">${botao('editaServico', '', 'Cancelar')}<button class="go">${s.id ? 'Salvar' : 'Adicionar'}</button></div>
    ${s.id ? botao('querExcluir', s.id, 'Excluir serviço', false, 'perigo') : ''}</form>`;
  const semUso = () => {
    const livres = (D.loja.categorias || []).filter(k => !servicosDaLoja().some(s => s.tipo === k));
    return !livres.length ? '' : `<section class="card"><b>Categorias sem serviço</b>${livres.map(k => `<div class="row between"><span>${esc(k)}</span>${botao('tiraCategoria', k, D.sair === k ? 'Toque para remover' : 'Remover')}</div>`).join('')}</section>`;
  };
  // lista por categoria; editar e criar abrem em janela
  const lista = servicosDaLoja(), item = s => `<button type="button" class="serv" data-a="editaServico" data-v="${s.id}"><span><b>${esc(s.nome)}</b><small>${duracao(s.minutos)}${s.ativo ? '' : ' · indisponível para o cliente'}</small></span><span>${brl(s.preco)}</span><em>Editar</em></button>`;
  const grupos = tiposDoNegocio().map(k => [k, lista.filter(s => s.tipo === k)]).filter(g => g[1].length);
  const s = D.edita === 'novo' ? { tipo: tiposDoNegocio()[0] } : lista.find(x => x.id === D.edita);
  const excluir = s?.id && D.sair === 'serv:' + s.id;
  const cat = D.sair?.startsWith('cat:') ? D.sair.slice(4) : '', daCat = lista.filter(x => x.tipo === cat);
  return `<h1>Serviços</h1>${botao('editaServico', 'novo', '+ Novo serviço', false, 'go')}
    <div class="servicos">${grupos.map(([k, l]) => `${k === 'padrao' && grupos.length === 1 ? '' : TIPOS[k] ? `<h3>${esc(nomeTipo(k))}</h3>` : `<div class="titulocat"><h3>${esc(k)}</h3>${botao('querExcluirCat', k, 'Excluir categoria')}</div>`}${l.map(item).join('')}`).join('') || '<div class="card mute">Nenhum serviço ainda.</div>'}</div>
    ${semUso()}${cat ? janela('Excluir categoria', `<section class="card"><h3>Excluir a categoria "${esc(cat)}"?</h3><div class="mute">${daCat.length === 1 ? 'O serviço "' + esc(daCat[0].nome) + '" também será excluído.' : 'Os ' + daCat.length + ' serviços dela também serão excluídos.'} Quem já marcou continua na agenda.</div>${botao('excluiCat', cat, 'Excluir categoria', false, 'perigo')}${botao('querExcluirCat', '', 'Voltar')}</section>`) : ''}${!s ? '' : janela(excluir ? 'Excluir serviço' : s.id ? 'Editar serviço' : 'Novo serviço', excluir ? `<section class="card"><h3>Excluir "${esc(s.nome)}"?</h3><div class="mute">Os clientes não poderão mais marcar. Quem já marcou continua na agenda.</div>${botao('excluiServico', s.id, 'Excluir serviço', false, 'perigo')}${botao('querExcluir', '', 'Voltar')}</section>` : linha(s))}`;
}
const novaSenha = () => [...crypto.getRandomValues(new Uint8Array(10))].map(n => 'abcdefghjkmnpqrstuvwxyz23456789'[n % 31]).join('');
async function acessoDono(negocio, email, senha) {
  const { data, error } = await db.functions.invoke('criar-dono', { body: { negocio_id: negocio.id, email, senha } });
  if (error) {
    const r = error.context;
    const corpo = r?.json ? await r.json().catch(() => null) : null;
    toast(corpo?.erro || (!r?.status || r.status === 404 ? 'A função de acesso ainda não foi publicada no Supabase.' : 'Não deu para criar o acesso.'));
    return false;
  }
  D.acesso = { id: negocio.id, nome: negocio.nome, email, senha: data.feito === 'ligado' ? '' : senha, feito: data.feito };
  return true;
}
function cartaoAcesso() {
  const a = D.acesso;
  if (!a || a.id !== D.loja.id) return '';
  const texto = `Seu acesso ao marquey (${a.nome})\n${new URL('.', location.href).href}\nE-mail: ${a.email}${a.senha ? '\nSenha: ' + a.senha + '\nTroque a senha em Minha loja.' : '\nUse a senha que você já tem.'}`;
  return `<section class="card acesso" role="status"><h3>${{ criado: 'Acesso criado', senha: 'Senha trocada', ligado: 'Acesso ligado (a conta já existia, a senha não mudou)' }[a.feito]}</h3>
    <div style="white-space:pre-line;overflow-wrap:anywhere">${esc(texto)}</div><div class="row"><a class="zap" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(texto)}">Enviar no WhatsApp</a>${botao('copiar', texto, 'Copiar')}</div></section>`;
}
const CORES = [['', 'Azul marquey'], ['#141414', 'Preto'], ['#1f5f4a', 'Verde'], ['#0f6c74', 'Petróleo'], ['#1d4ed8', 'Azul'], ['#5b3a9e', 'Roxo'], ['#9d2f6b', 'Rosa'], ['#7a2e3a', 'Vinho'], ['#a8431c', 'Terracota']];
// Reduz a imagem no próprio aparelho antes de guardar.
async function reduzLogo(arquivo) {
  const img = new Image(), url = URL.createObjectURL(arquivo);
  try { img.src = url; await img.decode(); } finally { URL.revokeObjectURL(url); }
  const k = Math.min(1, 240 / Math.max(img.width, img.height)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
  const x = c.getContext('2d'); x.drawImage(img, 0, 0, c.width, c.height);
  let dados = c.toDataURL('image/png');
  if (dados.length > 180000) { x.globalCompositeOperation = 'destination-over'; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); dados = c.toDataURL('image/jpeg', .85); }
  return dados;
}
function abaLoja() {
  const l = D.loja, link = new URL('?n=' + l.slug, location.href).href;
  const chave = (nome, ligado, titulo, ajuda) => `<label class="liga"><span><b>${titulo}</b><small>${ajuda}</small></span><input type="checkbox" name="${nome}" ${ligado ? 'checked' : ''}></label>`;
  return `<h1>Minha loja</h1>${cartaoAcesso()}
  <section class="card linklj"><div><h3>Link para seus clientes</h3><div class="url">${esc(link)}</div></div>
    <div class="row">${botao('copiar', link, 'Copiar link', false, 'go')}<a class="zap" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent('Marque seu horário: ' + link)}">Enviar no WhatsApp</a><a class="zap" target="_blank" rel="noopener" href="?cartaz=${esc(l.slug)}">QR code do balcão</a></div></section>
  ${'tema' in l ? `<form data-form="visual" class="card"><h3>Como o cliente vê</h3>
    <label class="f">Endereço do seu link<input name="slug" required pattern="[a-z0-9\\-]{3,40}" autocapitalize="off" value="${esc(l.slug)}"></label>
    <div class="mute">Se trocar, o link e o QR code antigos continuam funcionando.</div>
    <label class="f">Frase de boas-vindas (opcional)<input name="recado" maxlength="120" value="${esc(l.recado)}" placeholder="Ex.: Agende e venha tomar um café"></label>
    ${'endereco' in l ? `<label class="f">Endereço da loja (opcional)<input name="endereco" maxlength="120" value="${esc(l.endereco)}" placeholder="Rua, número e bairro"></label>
    <label class="f">WhatsApp da loja (opcional)<input name="fone" type="tel" value="${esc(l.fone)}" placeholder="Com DDD"></label>` : ''}
    ${'cor' in l ? `<div class="f">Logo da loja<div class="logoedita"><span id="previa">${imagemLoja(l) ? `<img src="${esc(imagemLoja(l))}" alt="Logo atual">` : 'Sem logo'}</span><label class="arquivo">Escolher imagem<input type="file" id="logoArq" accept="image/*"></label>${botao('tiraLogo', '1', 'Remover')}</div><input type="hidden" name="logo" value="${esc(l.logo)}"></div>
    <div class="f">Cor da loja<div class="cores">${CORES.map(([v, n]) => `<label title="${n}"><input type="radio" name="cor" value="${v}" aria-label="${n}" ${(l.cor || '') === v ? 'checked' : ''}><span style="background:${v || '#2b2a4a'}"></span></label>`).join('')}<label title="Outra cor"><input type="radio" name="cor" value="outra" aria-label="Outra cor" ${l.cor && !CORES.some(c => c[0] === l.cor) ? 'checked' : ''}><input type="color" name="corLivre" aria-label="Escolher outra cor" value="${l.cor || '#2b2a4a'}"></label></div></div>` : ''}
    <div class="f">Tela do cliente${escolhas('tema', [['claro', 'Clara'], ['escuro', 'Escura']], l.tema)}</div>
    <div class="row"><button class="go">Salvar</button><a class="zap" target="_blank" rel="noopener" href="?n=${esc(l.slug)}">Ver como cliente</a></div></form>` : ''}
  <div class="colunas"><div>
    <form data-form="loja" class="card"><h3>Funcionamento</h3>
      <label class="f">Nome do negócio<input name="nome" required value="${esc(l.nome)}"></label>
      <div class="tres"><label class="f">Abre<input name="abre" type="time" required value="${l.abre.slice(0, 5)}"></label><label class="f">Fecha<input name="fecha" type="time" required value="${l.fecha.slice(0, 5)}"></label><label class="f">Vagas juntas<input name="vagas" type="number" min="1" max="50" required value="${l.vagas}"></label></div>
      <div class="f">Dias abertos<div class="dias">${['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((d, i) => `<label><input type="checkbox" name="dia" value="${i}" ${l.dias_abertos.includes(i) ? 'checked' : ''}><span>${d}</span></label>`).join('')}</div></div>
      ${chave('auto', l.confirma_sozinho, 'Confirmar sozinho', 'O pedido já entra como marcado')}
      ${'na_lista' in l ? `${chave('na_lista', l.na_lista, 'Aparecer na página da cidade', 'Clientes novos encontram você e o marquey pode divulgar sua loja')}<label class="f">Cidade<input name="cidade" required maxlength="50" value="${esc(l.cidade)}"></label>` : ''}
      <button class="go">Salvar</button></form>
  </div><div>
    ${cartaoMensalidade()}
    <form data-form="fechar" class="card"><h3>Folga ou feriado</h3><div class="row junto"><input type="date" name="dia" required min="${diaISO()}" aria-label="Data"><button>Fechar o dia</button></div>
      ${D.fechadas.map(f => `<div class="row between"><span>${diaCurto(f.dia)}</span>${botao('reabre', f.dia, 'Reabrir')}</div>`).join('')}</form>
    ${D.admin ? `<form data-form="dono" class="card"><h3>Acesso do dono</h3><div class="mute">${l.dono_id ? 'Já existe um dono ligado. Repita o e-mail dele para trocar a senha.' : 'Nenhum dono ligado ainda.'}</div>
      <label class="f">E-mail do dono<input name="email" type="email" required autocomplete="off"></label><label class="f">Senha (mínimo 8)<input name="senha" minlength="8" autocomplete="off" value="${novaSenha()}"></label><button>${l.dono_id ? 'Salvar acesso' : 'Criar acesso'}</button></form>` : ''}
    <form data-form="senha" class="card"><h3>Minha conta</h3><div class="row junto"><input name="nova" type="password" required minlength="8" placeholder="Nova senha" aria-label="Nova senha" autocomplete="new-password"><button>Trocar senha</button></div>
      <div class="row">${botao('tema', '1', document.documentElement.dataset.theme === 'dark' ? 'Usar tela clara' : 'Usar tela escura')}${botao('sair', '1', 'Sair da conta')}</div></form>
  </div></div>`;
}
function cartaoLead(x) {
  const texto = `Oi ${x.contato}! Aqui é do marquey. Recebi seu pedido para o ${x.negocio}.`;
  return `<section class="card"><b>${esc(x.negocio)}</b><div class="mute">${esc(ramoNome(x.ramo))} · ${esc(x.cidade)} · ${esc(x.contato)} · ${esc(x.fone)}${x.email ? ' · ' + esc(x.email) : ''}</div>
    <div class="row"><a class="zap" target="_blank" rel="noopener" href="https://wa.me/55${esc(x.fone)}?text=${encodeURIComponent(texto)}">WhatsApp</a>${botao('usaLead', x.id, 'Usar dados', false, 'go')}${botao('descarta', x.id, D.sair === x.id ? 'Toque para descartar' : 'Descartar')}</div></section>`;
}
function abaNovo() {
  const p = D.lead || {}, slug = (p.negocio || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
  return `${D.admin && D.leads.length ? `<h3>Quero usar (${D.leads.length})</h3><div class="cartoes">${D.leads.map(cartaoLead).join('')}</div>` : ''}
  ${D.admin ? `<div class="row">${botao('copiar', new URL('?quero', location.href).href, 'Copiar link "Quero usar"')}${botao('copiar', new URL('?cidade', location.href).href, 'Copiar link da cidade')}</div>` : ''}
  <h1>${D.admin ? 'Novo negócio' : 'Quase lá'}</h1>${D.admin ? `<form data-form="novo" class="card"><label class="f">Nome<input name="nome" required maxlength="60" value="${esc(p.negocio)}"></label>
  <label class="f">Endereço do link (letras, números e hífen)<input name="slug" required pattern="[a-z0-9\\-]{3,40}" placeholder="nome-do-lava-rapido" autocapitalize="off" value="${esc(slug)}"></label>
  <label class="f">Ramo${chipsRamo(p.ramo)}</label>
  <label class="f">E-mail do dono (pode deixar para depois)<input name="email" type="email" autocomplete="off" value="${esc(p.email)}"></label><label class="f">Senha provisória (mínimo 8)<input name="senha" minlength="8" autocomplete="off" value="${novaSenha()}"></label><button class="go">Criar</button></form>` : '<div class="card">Seu acesso ainda não está ligado a um negócio. Fale com o suporte.</div>'}
  ${listaMensalidades()}
  ${D.admin ? `<form data-form="ramo" class="card"><h3>Ramos para escolher</h3><div class="mute">Lava-rápido, Pet shop, Barbearia e Outro serviço já vêm prontos.</div>
  ${ramosExtras.map(n => `<div class="row between"><span>${esc(n)}</span>${botao('tiraRamo', n, D.sair === n ? 'Toque para remover' : 'Remover')}</div>`).join('')}
  <div class="row"><input name="nome" required minlength="2" maxlength="29" placeholder="Novo ramo, ex.: Oficina" aria-label="Novo ramo"></div><button>Adicionar ramo</button></form>` : ''}`;
}
function painel() {
  const abas = [['agenda', 'Agenda'], ['servicos', 'Serviços'], ['resultados', 'Resultados'], ['loja', 'Minha loja']];
  if (D.admin) abas.push(['novo', 'Novo']);
  const ic = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICONES = {
    agenda: ic('<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18M9 15l2 2 4-4"/>'),
    servicos: ic('<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16v4M17 18h4"/>'),
    resultados: ic('<path d="M5 20v-6M12 20V5M19 20v-10"/>'),
    loja: ic('<path d="M4 10v10h16V10M3 10l2-6h14l2 6a3 3 0 01-6 0 3 3 0 01-6 0 3 3 0 01-6 0zM10 20v-5h4v5"/>'),
    novo: ic('<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>'),
  };
  if (!D.loja) D.aba = 'novo';
  const corpo = { agenda: abaAgenda, servicos: abaServicos, resultados: abaResultados, loja: abaLoja, novo: abaNovo }[D.aba]();
  tela(`${D.lojas.length > 1 ? `<select id="troca" aria-label="Negócio">${D.lojas.map(l => `<option value="${l.id}" ${l.id === D.loja.id ? 'selected' : ''}>${esc(l.nome)}</option>`).join('')}</select>` : ''}${corpo}${D.loja ? '' : botao('sair', '1', 'Sair da conta')}`,
    D.loja ? `<nav class="abas" style="grid-template-columns:repeat(${abas.length},1fr)">${abas.map(([k, n]) => botao('aba', k, ICONES[k] + `<span>${n}</span>` + (k === 'agenda' && novos() ? `<i class="bdg">${novos()}</i>` : k === 'novo' && D.leads.length ? `<i class="bdg">${D.leads.length}</i>` : ''), D.aba === k)).join('')}</nav>` : '', true);
  document.title = (novos() ? `(${novos()}) ` : '') + 'marquey';
}
const novos = () => D.pedidos.length + D.avisos.length;
const muda = (id, campos) => pede(db.from('agendamentos').update(campos).eq('id', id).select().single());

/* ---------- eventos ---------- */
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-a]'); if (!b) return;
  const a = b.dataset.a, v = b.dataset.v;
  try {
    if (a === 'tema') { const n = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = n; guarda('mc-tema', n); return painel(); }
    if (a === 'copiar') return navigator.clipboard.writeText(v).then(() => toast('Copiado.'), () => toast(v));
    if (a === 'temaCli') { guarda('mc-tema-cli', document.documentElement.dataset.theme === 'dark' ? 'claro' : 'escuro'); aparencia(); b.textContent = document.documentElement.dataset.theme === 'dark' ? 'Usar tela clara' : 'Usar tela escura'; return; }
    if (a === 'instalar') return abreInstalar(C.loja?.slug || le('mc-loja'));
    if (a === 'instalarJa') { $('#folha').remove(); const p = pedidoInstalar; pedidoInstalar = null; return p?.prompt(); }
    if (a === 'fechaFolha') { $('#folha').remove(); if (CODIGO) history.replaceState(null, '', '?c=' + CODIGO); return; }
    if (a === 'tipo') { C.tipo = v; return telaCliente(); }
    if (a === 'serv') { C.serv = v; return telaCliente(); }
    if (a === 'dia') { C.dia = v; return await buscaHoras(); }
    if (a === 'hora') { C.hora = v; return telaCliente(); }
    if (a === 'passo') {
      if (+v > 0 && C.passo === 2 && !C.hora) return toast('Escolha um horário.');
      C.passo += +v; if (C.passo === 2) return await buscaHoras(); return telaCliente();
    }
    if (a === 'marcar') {
      const fone = soDigitos(C.fone);
      if (C.nome.trim().length < 2) return toast('Digite seu nome.');
      if (!/^\d{10,11}$/.test(fone)) return toast('Digite o WhatsApp com DDD.');
      if (C.enviando) return; C.enviando = true; telaCliente();
      try {
        const codigo = await pede(db.rpc('agendar', { p_slug: C.loja.slug || SLUG, p_servico: C.serv, p_inicio: C.hora, p_nome: C.nome.trim(), p_fone: fone }));
        guardaMeu(codigo);
        try { if (sessionStorage.getItem('mc-de-' + SLUG)) { await db.rpc('marcar_origem', { p_codigo: codigo }); sessionStorage.removeItem('mc-de-' + SLUG); } } catch (e) {} guarda('mc-nome', C.nome); guarda('mc-fone', C.fone); await avisaDono(codigo); location.search = '?c=' + codigo;
      } catch (erro) { C.enviando = false; C.passo = 2; await buscaHoras(); }
      return;
    }
    if (a === 'motivo') { if (CODIGO) { motivo = v; return await telaAcompanha(); } D.motivo = v; return painel(); }
    if (a === 'querCancelar' || a === 'voltaCancelar') { querCancelar = a === 'querCancelar'; motivo = ''; return await telaAcompanha(); }
    if (a === 'remarcar') {
      const slug = (await pede(db.rpc('acompanhar', { p_codigo: CODIGO }))).slug;
      remarca = { loja: await pede(db.rpc('vitrine', { p_slug: slug })) };
      const hoje = diaISO(), primeiro = [0, 1, 2, 3, 4, 5, 6, 7].map(i => mais(hoje, i)).find(d => atende(remarca.loja, d)) || hoje;
      return await buscaRemarcar(primeiro);
    }
    if (a === 'rdia') return await buscaRemarcar(v);
    if (a === 'rhora') { remarca.hora = v; return await telaAcompanha(true); }
    if (a === 'rvolta') { remarca = null; return await telaAcompanha(); }
    if (a === 'rsalva') {
      b.disabled = true;
      const r = await db.rpc('remarcar', { p_codigo: CODIGO, p_inicio: remarca.hora });
      if (r.error) { toast(r.error.code === 'P0001' ? r.error.message : 'Não deu certo. Tente de novo.'); return await buscaRemarcar(remarca.dia); }
      remarca = null;
      if (r.data) { await avisaDono(CODIGO); toast('Horário remarcado.'); } else toast('Este horário não pode mais ser mudado por aqui.');
      scrollTo(0, 0); return await telaAcompanha();
    }
    if (a === 'cancelaCliente') {
      let r = await db.rpc('cancelar', { p_codigo: CODIGO, p_motivo: motivo });
      if (r.error?.code === 'PGRST202') r = await db.rpc('cancelar', { p_codigo: CODIGO });
      if (r.error) return toast('Não deu certo. Tente de novo.');
      querCancelar = false; if (r.data) await avisaDono(CODIGO); else toast('Este horário não pode mais ser cancelado por aqui.'); return await telaAcompanha();
    }
    if (a === 'sair') {
      const sub = temAviso() && await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
      if (sub) await db.from('inscricoes').delete().eq('endpoint', sub.endpoint);
      await db.auth.signOut(); return location.reload();
    }
    if (a === 'ligaAvisos') return await ligaAvisos();
    if (a === 'lembrei') { guarda('mc-lembrei-' + v, '1'); return setTimeout(painel, 500); }
    if (a === 'imprimir') return print();
    if (a === 'periodo') { D.periodo = v; await carregaResultados(); return painel(); }
    if (a === 'recebi') {
      const f = b.closest('form'), d = new FormData(f), atual = d.get('pago_ate'), hoje = diaISO();
      f.querySelector('[name=pago_ate]').value = maisUmMes(atual && atual >= hoje ? atual : hoje);
      return f.requestSubmit();
    }
    if (a === 'usaLead') { D.lead = D.leads.find(x => x.id === v); painel(); return document.querySelector('[data-form=novo]').scrollIntoView(); }
    if (a === 'tiraCategoria') {
      if (D.sair !== v) { D.sair = v; return painel(); }
      await guardaCategorias(D.loja.categorias.filter(k => k !== v)); D.sair = ''; return painel();
    }
    if (a === 'tiraRamo') {
      if (D.sair !== v) { D.sair = v; return painel(); }
      await pede(db.from('ramos').delete().eq('nome', v)); D.sair = ''; await carregaRamos(); return painel();
    }
    if (a === 'descarta') {
      if (D.sair !== v) { D.sair = v; return painel(); }
      await pede(db.from('interessados').update({ situacao: 'descartado' }).eq('id', v)); D.sair = ''; if (D.lead?.id === v) D.lead = null; await carregaLeads(); return painel();
    }
    if (a === 'aba') {
      D.aba = v; D.sair = ''; D.edita = null; scrollTo(0, 0);
      if (v === 'resultados') { await carregaResultados(); return painel(); }
      painel();
      if (v !== 'novo') return;
      const antes = D.leads.map(x => x.id).join();
      await carregaLeads();
      if (D.aba === 'novo' && antes !== D.leads.map(x => x.id).join() && !/INPUT|SELECT/.test(document.activeElement.tagName)) painel();
      return;
    }
    if (a === 'encaixe') { D.encaixe = v ? +v : null; return painel(); }
    if (a === 'tiraLogo') { const f = b.closest('form'); f.querySelector('[name=logo]').value = ''; f.querySelector('#previa').textContent = 'Sem logo'; return toast('Toque em Salvar para confirmar.'); }
    if (a === 'editaServico') { D.edita = v || null; D.sair = ''; return painel(); }
    if (a === 'querExcluirCat') { D.sair = v ? 'cat:' + v : ''; D.edita = null; return painel(); }
    if (a === 'excluiCat') {
      await pede(db.from('servicos').update({ excluido: true, ativo: false }).eq('negocio_id', D.loja.id).eq('tipo', v).select());
      await guardaCategorias((D.loja.categorias || []).filter(k => k !== v));
      D.sair = ''; await carrega(); return toast('Categoria excluída.');
    }
    if (a === 'querExcluir') { D.sair = v ? 'serv:' + v : ''; return painel(); }
    if (a === 'excluiServico') {
      await pede(db.from('servicos').update({ excluido: true, ativo: false }).eq('id', v).select().single());
      D.sair = ''; D.edita = null; await carrega(); return toast('Serviço excluído.');
    }
    if (a === 'abrir') { D.aberto = D.aberto === v ? '' : v; D.sair = ''; D.motivo = ''; return painel(); }
    if (a === 'filtro') {
      // o botão muda na hora; a lista chega em seguida
      D.encaixe = null; D.filtro = v; D.buscando = true; D.ag = []; painel(); return await carrega();
    }
    if (a === 'querCancela') { D.sair = v; D.motivo = ''; return painel(); }
    if (a === 'reabre') { await pede(db.from('datas_fechadas').delete().eq('negocio_id', D.loja.id).eq('dia', v)); return await carrega(); }
    const ag = [...D.ag, ...D.pedidos, ...D.avisos, ...(D.achados || [])].find(x => x.id === v); if (!ag) return;
    b.disabled = true;
    if (a === 'confirma') await muda(v, { status: 'marcado' });
    if (a === 'comeca') await muda(v, { status: 'andamento', comecou_em: new Date().toISOString() });
    if (a === 'mais') await muda(v, { fim: new Date(+new Date(ag.fim) + 900000).toISOString() });
    if (a === 'pronto') await muda(v, { status: 'pronto' });
    if (a === 'entrega') await muda(v, { status: 'entregue' });
    if (a === 'visto') await muda(v, { cancel_visto: true });
    if (a === 'cancela') {
      const r = await db.from('agendamentos').update({ status: 'cancelado', cancelado_por: 'dono', motivo_cancelamento: D.motivo || null }).eq('id', v).select().single();
      if (r.error) await muda(v, { status: 'cancelado' });
      D.sair = ''; D.motivo = '';
    }
    await carrega();
  } catch (erro) { console.warn(erro.message); }
});
document.addEventListener('input', e => { if (e.target.id === 'busca') { buscaCidade = e.target.value; $('#lojas').innerHTML = listaCidade(); } if (e.target.id === 'nome') C.nome = e.target.value; if (e.target.id === 'fone') C.fone = e.target.value; });
let buscaT;
document.addEventListener('input', e => {
  if (e.target.id !== 'achaCliente') return;
  D.busca = e.target.value; clearTimeout(buscaT);
  // atualiza só a lista, para o teclado continuar aberto
  buscaT = setTimeout(async () => { await procuraCliente().catch(() => {}); const l = $('#achados'); if (l) l.innerHTML = listaAchados(); }, 300);
});
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.name === 'ramo') { const campo = t.closest('form').querySelector('[name=ramoOutro]'); if (campo) { const outro = t.value === 'outro'; campo.parentElement.hidden = !outro; campo.required = outro; if (outro) campo.focus(); } return; }
  if (t.name === 'tipo') { const campo = t.closest('form').querySelector('[name=tipoNovo]'), novo = t.value === '__novo'; campo.parentElement.hidden = !novo; if (novo) campo.focus(); return; }
  if (t.name === 'corLivre') { t.closest('label').querySelector('[type=radio]').checked = true; return; }
  if (t.id === 'logoArq') {
    const arquivo = t.files[0]; if (!arquivo) return;
    try {
      const dados = await reduzLogo(arquivo), f = t.closest('form');
      f.querySelector('[name=logo]').value = dados; f.querySelector('#previa').innerHTML = `<img src="${esc(dados)}" alt="Logo nova">`; toast('Toque em Salvar para confirmar.');
    } catch (erro) { toast('Não deu para ler essa imagem. Tente PNG ou JPG.'); }
    return;
  }
  try {
    if (t.id === 'data' && t.value) { C.dia = t.value; await buscaHoras(); }
    if (t.id === 'diaDono' && t.value) { D.encaixe = null; D.dia = t.value; D.filtro = 'data'; await carrega(); }
    if (t.id === 'troca') { D.edita = null; D.busca = ''; D.achados = null; D.encaixe = null; D.loja = D.lojas.find(l => l.id === t.value); guarda('mc-loja', t.value); await carrega(); }
    if (t.dataset.pagar && t.value) { await muda(t.dataset.pagar, { pago_com: t.value }); await carrega(); }
  } catch (erro) { console.warn(erro.message); }
});
document.addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target, d = new FormData(f), tipo = f.dataset.form;
  try {
    if (tipo === 'quero') {
      const fone = soDigitos(d.get('fone'));
      if (!/^\d{10,11}$/.test(fone)) return toast('Digite o WhatsApp com DDD.');
      await pede(db.rpc('quero_usar', { p_negocio: d.get('negocio'), p_ramo: (d.get('ramo') === 'outro' && d.get('ramoOutro').trim()) || d.get('ramo'), p_contato: d.get('contato'), p_fone: fone, p_email: d.get('email'), p_cidade: d.get('cidade') }));
      return telaQuero(true);
    }
    if (tipo === 'login') {
      const { error } = await db.auth.signInWithPassword({ email: d.get('email'), password: d.get('senha') });
      if (error) return toast('E-mail ou senha não conferem.');
      return await carregaLojas();
    }
    if (tipo === 'dono') {
      if (!await acessoDono(D.loja, d.get('email').trim(), d.get('senha'))) return;
      D.lojas = await pede(db.from('negocios').select('*').order('nome')); D.loja = D.lojas.find(l => l.id === D.loja.id); scrollTo(0, 0); return painel();
    }
    if (tipo === 'senha') {
      const { error } = await db.auth.updateUser({ password: d.get('nova') });
      if (error) return toast(error.code === 'same_password' ? 'Escolha uma senha diferente da atual.' : 'Não deu para trocar. Saia, entre de novo e tente.');
      f.reset(); return toast('Senha trocada.');
    }
    if (tipo === 'mensalidade') {
      const fone = soDigitos(d.get('fone'));
      if (fone && !/^\d{10,11}$/.test(fone)) return toast('Confira o WhatsApp com DDD.');
      await pede(db.from('mensalidades').upsert({ negocio_id: D.loja.id, valor: +d.get('valor'), pago_ate: d.get('pago_ate') || null, fone: fone || null }));
      await carregaMensalidades(); painel(); return toast('Mensalidade salva.');
    }
    if (tipo === 'ramo') {
      const nome = d.get('nome').trim();
      if (Object.entries(MODELOS).some(([k, m]) => [k, m[0].toLowerCase()].includes(nome.toLowerCase()))) return toast('Esse ramo já existe.');
      await pede(db.from('ramos').insert({ nome })); await carregaRamos(); painel(); return toast('Ramo adicionado.');
    }
    if (tipo === 'servico') {
      let categoria = d.get('tipo');
      if (categoria === '__novo') {
        const nova = d.get('tipoNovo').trim();
        if (!nova) return toast('Dê um nome para a nova categoria.');
        categoria = [...Object.keys(TIPOS), ...tiposDoNegocio()].find(k => nomeTipo(k).toLowerCase() === nova.toLowerCase()) || nova;
      }
      const minutos = Math.round(+d.get('tempo') * UNIDADES[d.get('unidade')]);
      const aberto = [D.loja.abre, D.loja.fecha].map(h => +h.slice(0, 2) * 60 + +h.slice(3, 5));
      if (minutos < 5 || minutos > 43200) return toast('A duração vai de 5 minutos a 30 dias.');
      if (d.get('unidade') === 'dias' && minutos < 1440) return toast('Em dias, o mínimo é 1. Para menos, use horas.');
      if (minutos < 1440 && minutos > aberto[1] - aberto[0]) return toast('Não cabe no seu horário de funcionamento. Use dias.');
      const s = { nome: d.get('nome').trim(), tipo: categoria, preco: +d.get('preco'), minutos, ativo: d.has('ativo') };
      await pede(f.dataset.id ? db.from('servicos').update(s).eq('id', f.dataset.id).select().single() : db.from('servicos').insert({ ...s, negocio_id: D.loja.id }));
      await guardaCategorias([...new Set([...tiposDoNegocio(), categoria])].filter(k => !TIPOS[k]));
    }
    if (tipo === 'loja') {
      if (d.get('fecha') <= d.get('abre')) return toast('O horário de fechar precisa ser depois do de abrir.');
      await pede(db.from('negocios').update({ nome: d.get('nome').trim(), abre: d.get('abre'), fecha: d.get('fecha'), vagas: +d.get('vagas'), dias_abertos: d.getAll('dia').map(Number), confirma_sozinho: d.has('auto'), ...(d.has('cidade') && { cidade: d.get('cidade').trim(), na_lista: d.has('na_lista') }) }).eq('id', D.loja.id).select().single());
      D.lojas = await pede(db.from('negocios').select('*').order('nome')); D.loja = D.lojas.find(l => l.id === D.loja.id);
    }
    if (tipo === 'visual') {
      const slug = d.get('slug').trim().toLowerCase();
      const fone = soDigitos(d.get('fone') || '');
      if (fone && !/^\d{10,11}$/.test(fone)) return toast('Confira o WhatsApp com DDD.');
      const mais_ = d.has('endereco') ? { endereco: d.get('endereco').trim() || null, fone: fone || null } : {};
      const cor = d.get('cor') === 'outra' ? d.get('corLivre') : d.get('cor');
      if (d.has('logo')) Object.assign(mais_, { logo: d.get('logo') || null, cor: cor || null });
      const { error } = await db.from('negocios').update({ slug, recado: d.get('recado').trim() || null, tema: d.get('tema'), ...mais_ }).eq('id', D.loja.id).select().single();
      if (error) return toast(error.code === '23505' || error.code === 'P0001' ? 'Esse endereço já está em uso.' : 'Não deu para salvar. Confira o endereço.');
      D.lojas = await pede(db.from('negocios').select('*').order('nome')); D.loja = D.lojas.find(l => l.id === D.loja.id);
    }
    if (tipo === 'encaixe') {
      const fone = soDigitos(d.get('fone'));
      if (fone && !/^\d{10,11}$/.test(fone)) return toast('Confira o WhatsApp com DDD.');
      await pede(db.rpc('encaixar', { p_negocio: D.loja.id, p_servico: d.get('servico'), p_inicio: new Date(f.dataset.dia + 'T' + d.get('hora') + ':00-03:00').toISOString(), p_nome: d.get('nome').trim(), p_fone: fone || null }));
      D.encaixe = null; await carrega(); return toast('Encaixado.');
    }
    if (tipo === 'fechar') await pede(db.from('datas_fechadas').insert({ negocio_id: D.loja.id, dia: d.get('dia') }));
    if (tipo === 'novo') {
      const ramo = d.get('ramo');
      const n = await pede(db.from('negocios').insert({ nome: d.get('nome').trim(), slug: d.get('slug').trim().toLowerCase(), ramo }).select().single());
      await pede(db.from('servicos').insert(modelo(ramo)[1].map(([nome, t, preco, minutos]) => ({ negocio_id: n.id, nome, tipo: t, preco, minutos }))));
      D.loja = n; guarda('mc-loja', n.id); D.aba = 'loja'; D.acesso = null;
      if (D.lead) { await db.from('interessados').update({ situacao: 'criado' }).eq('id', D.lead.id); D.lead = null; }
      const email = d.get('email').trim(), ok = email ? await acessoDono(n, email, d.get('senha')) : true;
      await carregaLojas(); if (ok) toast('Negócio criado. Confira os preços em Serviços.'); return;
    }
    if (tipo === 'servico') D.edita = null;
    toast('Salvo.'); await carrega();
  } catch (erro) { console.warn(erro.message); }
});

// Área realmente visível: o Chrome do iPhone esconde atrás da barra dele o que fica preso no pé da página.
function medeTela() {
  const v = window.visualViewport; if (!v) return;
  document.documentElement.style.setProperty('--vv-topo', Math.max(0, v.offsetTop) + 'px');
  document.documentElement.style.setProperty('--vv-alt', v.height + 'px');
}
if (window.visualViewport) {
  if (/CriOS|EdgiOS|FxiOS/.test(navigator.userAgent)) document.documentElement.classList.add('barra-medida');
  ['resize', 'scroll'].forEach(e => visualViewport.addEventListener(e, medeTela));
  // depois de fechar o teclado ou voltar para a aba, o iPhone demora um pouco para informar a medida certa
  ['pageshow', 'orientationchange', 'focusout', 'visibilitychange'].forEach(e => addEventListener(e, () => setTimeout(medeTela, 350), true));
  medeTela();
}

// Marca quando há um campo de texto em uso. A volta espera um instante: se a barra reaparecesse no meio do toque, engoliria o botão.
const campoTexto = e => e?.matches?.('textarea, input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=color])');
let digitaT;
document.addEventListener('focusin', e => { if (campoTexto(e.target)) { clearTimeout(digitaT); document.documentElement.classList.add('digitando'); } });
document.addEventListener('focusout', () => { clearTimeout(digitaT); digitaT = setTimeout(() => { if (!campoTexto(document.activeElement)) document.documentElement.classList.remove('digitando'); }, 300); });

let atualiza = null;
const recarrega = () => { if (!document.hidden && atualiza && !querCancelar && !remarca) atualiza()?.catch(() => {}); };
document.addEventListener('visibilitychange', recarrega);
setInterval(recarrega, 8000);
navigator.serviceWorker?.addEventListener('message', recarrega);
(async function () {
  const doCliente = SLUG || CODIGO || Q.has('meus') || Q.has('quero') || Q.has('cidade') || Q.has('cartaz');
  const tema = le('mc-tema'); if (tema && !doCliente) document.documentElement.dataset.theme = tema;
  if (doCliente) aparencia();
  // horários que vieram junto com o ícone criado na tela de início
  if (location.hash.startsWith('#h=')) location.hash.slice(3).split(',').reverse().forEach(guardaMeu);
  if (doCliente) navigator.serviceWorker?.register('sw.js').catch(() => {});
  // Logo leva ao início: o painel para quem está logado; para o cliente, o agendamento do mesmo negócio.
  if (SLUG) guarda('mc-loja', SLUG);
  try { if (SLUG && Q.get('de') === 'cidade') sessionStorage.setItem('mc-de-' + SLUG, '1'); } catch (e) {}
  const loja = SLUG || le('mc-loja');
  inicioDaLoja(loja);
  if (!TELA_DE_CLIENTE) db.auth.getSession().then(({ data }) => { if (!data.session && loja) document.querySelector('.logo').href = '?n=' + encodeURIComponent(loja); });
  try {
    if (!CODIGO && !Q.has('meus')) await carregaRamos();
    if (CODIGO) { await telaAcompanha(); atualiza = () => telaAcompanha(); }
    else if (Q.has('meus')) await telaMeus();
    else if (Q.has('quero')) telaQuero();
    else if (Q.has('cartaz')) await telaCartaz(Q.get('cartaz'));
    else if (Q.has('cidade')) await telaCidade();
    else if (SLUG) {
      C.loja = await pede(db.rpc('vitrine', { p_slug: SLUG }));
      if (C.loja) { aparencia(C.loja.tema, C.loja.cor); guarda('mc-loja', C.loja.slug || SLUG); telaCliente(); convidaInstalar(C.loja.slug || SLUG); buscaProximo().catch(() => {}); } else tela('<h1>Negócio não encontrado</h1><div class="card">Confira se o link está certo.</div>');
    } else {
      const { data } = await db.auth.getSession();
      if (data.session) await carregaLojas(); else telaLogin();
      atualiza = () => D.loja && D.aba === 'agenda' && !D.sair && D.encaixe == null && !/INPUT|SELECT/.test(document.activeElement.tagName) ? carrega() : null;
    }
  } catch (erro) { console.warn(erro.message); tela('<h1>Não deu para carregar</h1><div class="card">Confira a internet e recarregue a página.</div>'); }
})();
