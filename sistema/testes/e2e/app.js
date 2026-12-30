const { chromium } = require('playwright');
const ok = (c, r) => { console.log((c ? 'ok: ' : 'FALHOU: ') + r); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(), erros = [], fotos = process.env.FOTOS;
  const nova = async () => { const p = await (await b.newContext({ viewport: { width: 390, height: 780 } })).newPage(); p.on('pageerror', e => erros.push(e.message)); return p; };
  const base = 'http://localhost:54331/', dono = await nova(), cli = await nova();
  // abre a janela de um serviço novo, ou do primeiro da lista
  const janelaServico = async qual => {
    if (await dono.locator('.folhaform').count()) await dono.click('.folhaform [data-a=editaServico]');
    await (qual === 'primeiro' ? dono.locator('.serv').first() : dono.locator('[data-a=editaServico][data-v=novo]')).click();
    return dono.locator('.folhaform form[data-form=servico]');
  };
  const foto = async (p, n) => { if (!fotos) return; await p.evaluate(() => document.querySelector('#abertura')?.remove()); await p.screenshot({ path: fotos + '/' + n + '.png' }); };
  await dono.goto(base);
  await dono.fill('[name=email]', 'admin@teste.com'); await dono.fill('[name=senha]', 'errada'); await dono.click('form button');
  await dono.waitForSelector('#toast:visible'); ok((await dono.textContent('#toast')).includes('não conferem'), 'senha errada é recusada');
  await dono.fill('[name=senha]', 'senha-de-teste'); await dono.click('form button');
  await dono.fill('[name=nome]', 'Lava do Piloto'); await dono.fill('[name=slug]', 'lava-piloto'); await dono.selectOption('[name=ramo]', 'lava'); await dono.click('form[data-form=novo] button');
  await dono.waitForSelector('text=Link para seus clientes'); ok(true, 'admin cria o negócio pelo app');
  for (let i = 0; i < 7; i++) await dono.locator('[name=dia]').nth(i).check();
  await dono.check('[name=auto]', { force: true }); await dono.uncheck('[name=auto]');
  await dono.click('form[data-form=loja] button'); await dono.waitForSelector('#toast:has-text("Salvo")'); ok(true, 'salva horários da loja');

  await cli.goto(base + '?n=lava-piloto');
  await cli.click('text=Continuar'); await cli.click('[data-a=dia] >> text=Amanhã'); await cli.locator('.slots button').first().click();
  await foto(cli, 'c2'); await cli.click('text=Continuar');
  await cli.fill('#nome', 'Ana Teste'); await cli.fill('#fone', '(16) 99999-0000'); await cli.click('[data-a=marcar]');
  await cli.waitForURL('**/?c=*'); await cli.waitForSelector('text=Pedido enviado'); ok(true, 'cliente marca e recebe o link'); await foto(cli, 'c3');

  await dono.click('[data-a=aba][data-v=agenda]'); await dono.click('[data-a=filtro][data-v=amanha]');
  await dono.waitForSelector('text=Chegou um pedido novo'); ok(true, 'dono recebe o pedido'); await foto(dono, 'd1');
  await dono.click('[data-a=confirma]'); await dono.waitForSelector('[data-a=comeca]');
  await cli.reload(); await cli.waitForSelector('text=Tá marcado!'); ok(true, 'cliente vê a confirmação');
  await dono.click('[data-a=comeca]'); await dono.waitForSelector('[data-a=pronto]');
  await cli.reload(); await cli.waitForSelector('text=/Faltam \\d+ min/'); ok(true, 'cliente vê o tempo que falta');
  await dono.click('[data-a=abrir]'); await dono.selectOption('[data-pagar]', 'pix'); await dono.waitForSelector('text=pago: pix'); ok(true, 'registra pagamento');
  await foto(dono, 'd2');
  await dono.click('[data-a=mais]'); await dono.click('[data-a=pronto]'); await dono.waitForSelector('[data-a=entrega]');
  await cli.reload(); await cli.waitForSelector('text=Pode vir buscar!'); ok(true, 'cliente é avisado que ficou pronto');
  await dono.click('[data-a=aba][data-v=servicos]');
  const f = await janelaServico(); await f.locator('[name=nome]').fill('Cera'); await f.locator('[name=preco]').fill('25'); await f.locator('button.go').click();
  await dono.waitForSelector('.serv:has-text("Cera")', { timeout: 8000 }); ok(true, 'adiciona serviço');
  await dono.reload(); await dono.waitForSelector('.abas'); ok(true, 'login continua após recarregar');
  // cancelamento com motivo, protocolo e computador
  const marca = async (nome, fone, i) => {
    await cli.goto(base + '?n=lava-piloto'); await cli.click('text=Continuar'); await cli.click('[data-a=dia] >> text=Amanhã');
    await cli.locator('.slots button').nth(i).click(); await cli.click('text=Continuar');
    await cli.fill('#nome', nome); await cli.fill('#fone', fone); await cli.click('[data-a=marcar]'); await cli.waitForSelector('.proto b');
    return cli.textContent('.proto b');
  };
  const proto = await marca('Bia Cancela', '16988880000', 4);
  ok(/^[0-9A-F]{4}$/.test(proto), 'cliente recebe protocolo'); await foto(cli, 'p1');
  await dono.click('[data-a=aba][data-v=agenda]'); await dono.reload(); await dono.click('[data-a=filtro][data-v=amanha]');
  await dono.waitForSelector(`.cod:has-text("${proto}")`); ok(true, 'dono vê o mesmo protocolo');
  await cli.click('text=Cancelar horário'); await cli.click('[data-a=motivo][data-v="Imprevisto"]'); await foto(cli, 'p2');
  await cli.click('text=Confirmar cancelamento'); await cli.waitForSelector('text=Motivo: Imprevisto'); ok(true, 'cliente cancela com motivo');
  await dono.reload(); await dono.waitForSelector('text=Um cliente cancelou'); await dono.waitForSelector('text=Cliente cancelou: Imprevisto'); ok(true, 'dono é avisado do cancelamento e do motivo'); await foto(dono, 'p3');
  await dono.setViewportSize({ width: 1920, height: 960 }); await dono.waitForTimeout(300); await foto(dono, 'pc');
  ok(await dono.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'computador sem rolagem lateral');
  await dono.setViewportSize({ width: 360, height: 740 });
  ok(await dono.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'celular pequeno sem rolagem lateral');
  await dono.click('[data-a=visto]'); await dono.waitForSelector('text=Um cliente cancelou', { state: 'detached' }); ok(true, 'dono marca o aviso como visto');
  await marca('Caio Recusa', '16977770000', 6);
  await dono.reload(); await dono.click('[data-a=filtro][data-v=amanha]'); await dono.click('.ag.novo .abre'); await dono.click('text=Recusar');
  await dono.waitForSelector('.folhaform'); ok(true, 'motivo do cancelamento abre em janela'); await dono.waitForTimeout(600); await foto(dono, 'janela');
  await dono.click('[data-a=motivo][data-v="Sem vaga"]'); await dono.click('text=Confirmar cancelamento'); await dono.waitForSelector('summary:has-text("Cancelados")');
  await cli.reload(); await cli.waitForSelector('text=Motivo: Sem vaga'); ok(true, 'dono recusa com motivo e o cliente vê');
  // categorias do ramo e categoria nova
  await dono.click('[data-a=aba][data-v=servicos]');
  const g = await janelaServico();
  const opcoes = await g.locator('.chips span').allTextContents();
  ok(opcoes.join() === 'Moto,Carro,SUV / picape,+ Nova', 'lava-rápido só mostra as categorias dele: ' + opcoes.join(', '));
  await g.locator('[name=nome]').fill('Lavagem pesada'); await g.locator('[name=tipo][value=__novo]').check();
  await g.locator('[name=tipoNovo]').fill('Caminhão'); await g.locator('[name=preco]').fill('200'); await g.locator('button.go').click();
  await dono.waitForSelector('.serv:has-text("Lavagem pesada")'); await foto(dono, 'lista');
  ok((await (await janelaServico()).locator('.chips span', { hasText: 'Caminhão' }).count()) === 1, 'categoria nova fica disponível');
  // duas categorias novas no mesmo serviço: a primeira não pode sumir
  await dono.click('.folhaform [data-a=editaServico]');
  // o mesmo serviço nas duas vezes (a lista muda de ordem quando a categoria muda)
  const mesmo = await dono.locator('.serv b').first().textContent(), idMesmo = await dono.locator('.serv').first().getAttribute('data-v');
  for (const nome of ['Blindado', 'Importado']) {
    await dono.click(`.serv[data-v="${idMesmo}"]`); const c = dono.locator('.folhaform form[data-form=servico]');
    await c.locator('.chips label', { hasText: '+ Nova' }).click(); await c.locator('[name=tipoNovo]').fill(nome); await c.locator('button.go').click(); await dono.waitForTimeout(900);
  }
  const ult = await janelaServico();
  ok((await ult.locator('.chips span', { hasText: 'Blindado' }).count()) === 1 && (await ult.locator('.chips span', { hasText: 'Importado' }).count()) === 1, 'categoria nova inclui sem substituir a anterior');
  await dono.click('.folhaform [data-a=editaServico]'); await dono.click('[data-a=tiraCategoria][data-v=Blindado]'); await dono.click('[data-a=tiraCategoria][data-v=Blindado]'); await dono.waitForTimeout(600);
  await janelaServico(); ok((await ult.locator('.chips span', { hasText: 'Blindado' }).count()) === 0, 'categoria sem serviço pode ser removida');
  await cli.goto(base + '?n=lava-piloto'); await cli.click('[data-a=tipo] >> text=Caminhão'); await cli.waitForSelector('text=Lavagem pesada'); ok(true, 'cliente vê a categoria nova');
  // duração em horas e em dias
  await dono.click('.folhaform [data-a=editaServico]');
  await dono.click('[data-a=aba][data-v=servicos]');
  const novoServico = async (nome, tempo, un) => {
    const f = await janelaServico();
    await f.locator('[name=nome]').fill(nome); await f.locator('[name=preco]').fill('100'); await f.locator('[name=tipo][value=carro]').check();
    await f.locator('[name=tempo]').fill(tempo); await f.locator('[name=unidade]').selectOption(un); await f.locator('button.go').click();
  };
  await novoServico('Longo demais', '20', 'horas'); await dono.waitForSelector('#toast:has-text("Use dias")'); ok(true, 'avisa quando não cabe no dia');
  await novoServico('Polimento', '2', 'horas'); await dono.waitForSelector('.serv:has-text("Polimento")');
  await novoServico('Pintura', '2', 'dias'); await dono.waitForSelector('.serv:has-text("Pintura")');
  await cli.goto(base + '?n=lava-piloto'); await cli.click('[data-a=tipo] >> text=Carro');
  ok(await cli.locator('[data-a=serv]:has-text("Polimento") small').textContent() === '2h' && await cli.locator('[data-a=serv]:has-text("Pintura") small').textContent() === '2 dias', 'cliente vê horas e dias');
  await cli.click('[data-a=serv] >> text=Pintura'); await cli.click('text=Continuar'); await cli.click('[data-a=dia] >> text=Amanhã'); await cli.locator('.slots button').first().waitFor();
  await cli.locator('.slots button').last().click(); await cli.click('text=Continuar'); await cli.waitForSelector('text=fica pronto'); ok(true, 'serviço de dias tem horário e mostra quando fica pronto');
  await cli.fill('#nome', 'Edu Pintura'); await cli.fill('#fone', '16933330000'); await cli.click('[data-a=marcar]'); await cli.waitForSelector('.proto'); ok(true, 'marca serviço de dois dias');
  await dono.click('[data-a=aba][data-v=loja]'); await dono.setViewportSize({ width: 1280, height: 900 }); await dono.waitForTimeout(300); await foto(dono, 'loja-pc');
  ok(await dono.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'minha loja sem rolagem lateral no computador');
  await dono.setViewportSize({ width: 360, height: 1300 }); await dono.waitForTimeout(300); await foto(dono, 'loja-cel');
  ok(await dono.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'minha loja sem rolagem lateral no celular');
  await dono.click('[data-a=aba][data-v=servicos]'); await dono.waitForTimeout(300); await foto(dono, 'serv-cel');
  // acesso do dono criado pela tela
  await dono.setViewportSize({ width: 390, height: 780 });
  await dono.click('[data-a=aba][data-v=novo]');
  await dono.fill('[name=nome]', 'Pet do Teste'); await dono.fill('[name=slug]', 'pet-teste'); await dono.selectOption('[name=ramo]', 'pet');
  await dono.fill('[name=email]', 'dono@teste.com'); await dono.fill('[name=senha]', 'primeira-senha'); await dono.click('form[data-form=novo] button');
  await dono.waitForSelector('text=Acesso criado', { timeout: 15000 }).catch(async e => { console.log('DIAG', await dono.evaluate(() => JSON.stringify({ toast: document.querySelector('#toast').textContent, aba: D.aba, loja: D.loja?.slug, acesso: D.acesso, invalidos: [...document.querySelectorAll('form[data-form=novo] :invalid')].map(x => x.name), slug: document.querySelector('[name=slug]')?.value }))); throw e; }); ok(true, 'admin cria negócio já com o acesso do dono'); await foto(dono, 'a1');
  const d2 = await nova(); await d2.goto(base);
  const entra = async (p, e, s) => { await p.fill('[name=email]', e); await p.fill('[name=senha]', s); await p.click('form[data-form=login] button'); };
  await entra(d2, 'dono@teste.com', 'primeira-senha'); await d2.waitForSelector('.abas');
  ok(await d2.locator('[data-v=novo]').count() === 0 && await d2.locator('#troca').count() === 0, 'dono entra e vê só o negócio dele');
  await d2.click('[data-a=aba][data-v=loja]'); ok(await d2.locator('form[data-form=dono]').count() === 0, 'dono não vê o cadastro de acesso');
  await d2.fill('[name=nova]', 'senha-escolhida'); await d2.click('form[data-form=senha] button'); await d2.waitForSelector('#toast:has-text("Senha trocada")'); ok(true, 'dono troca a própria senha');
  const barrado = await d2.evaluate(async () => (await db.functions.invoke('criar-dono', { body: { negocio_id: D.loja.id, email: 'x@teste.com', senha: '12345678' } })).error?.context.status);
  ok(barrado === 403, 'dono não consegue criar acessos');
  await dono.fill('form[data-form=dono] [name=email]', 'dono@teste.com'); await dono.fill('form[data-form=dono] [name=senha]', 'senha-redefinida'); await dono.click('form[data-form=dono] button');
  await dono.waitForSelector('text=Senha trocada'); await d2.click('text=Sair da conta'); await entra(d2, 'dono@teste.com', 'senha-redefinida'); await d2.waitForSelector('.abas'); ok(true, 'admin redefine a senha do dono');
  await dono.fill('form[data-form=dono] [name=email]', 'admin@teste.com'); await dono.fill('form[data-form=dono] [name=senha]', 'tentativa-indevida'); await dono.click('form[data-form=dono] button');
  await dono.waitForSelector('text=Acesso ligado'); await d2.click('[data-a=aba][data-v=loja]').catch(() => {});
  const d3 = await nova(); await d3.goto(base); await entra(d3, 'admin@teste.com', 'senha-de-teste'); await d3.waitForSelector('.abas'); ok(true, 'ligar um e-mail existente não muda a senha dele');
  // aviso no celular: o aparelho de teste é registrado direto, porque o navegador do teste não tem serviço de push
  // o passo anterior ligou o admin a este negócio; devolve ao dono de teste
  await dono.fill('form[data-form=dono] [name=email]', 'dono@teste.com'); await dono.fill('form[data-form=dono] [name=senha]', ''); await dono.click('form[data-form=dono] button');
  await dono.waitForSelector('.acesso:has-text("dono@teste.com")');
  await d2.reload(); await d2.waitForSelector('.abas');
  await d2.click('[data-a=aba][data-v=agenda]');
  await d2.evaluate(async () => { await db.from('inscricoes').upsert({ endpoint: 'http://127.0.0.1:54334/aparelho' }); });
  const petId = await d2.evaluate(() => D.loja.id); ok(!!petId, 'dono registra o aparelho');
  const recebidos = async () => (await (await fetch('http://127.0.0.1:54334/')).json());
  const antes = (await recebidos()).length;
  await cli.goto(base + '?n=pet-teste'); await cli.click('text=Continuar'); await cli.click('[data-a=dia] >> text=Amanhã'); await cli.locator('.slots button').first().click(); await cli.click('text=Continuar');
  await cli.fill('#nome', 'Duda Aviso'); await cli.fill('#fone', '16966660000'); await cli.click('[data-a=marcar]'); await cli.waitForSelector('.proto');
  const chegou = await recebidos(); ok(chegou.length === antes + 1, 'pedido novo gera um aviso ao dono');
  const [, jwtPush, chavePush] = chegou.at(-1).match(/^vapid t=([^,]+), k=(.+)$/);
  const [h, c, sig] = jwtPush.split('.'), pub = await crypto.subtle.importKey('raw', Buffer.from(chavePush, 'base64url'), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, Buffer.from(sig, 'base64url'), Buffer.from(h + '.' + c)), 'assinatura do aviso é válida');
  const codigoPet = new URL(cli.url()).searchParams.get('c');
  await cli.evaluate(c => avisaDono(c), codigoPet); ok((await recebidos()).length === antes + 1, 'o mesmo pedido não avisa duas vezes');
  await cli.click('text=Cancelar horário'); await cli.click('text=Confirmar cancelamento'); await cli.waitForSelector('text=Horário cancelado'); await cli.waitForTimeout(800);
  ok((await recebidos()).length === antes + 2, 'cancelamento também avisa');
  ok(await d2.evaluate(async () => (await db.from('config_servidor').select('*')).error !== null), 'dono não lê a chave secreta do aviso');

  // quero usar e página da cidade
  const v = await nova(); await v.goto(base + '?cidade'); await v.waitForSelector('a.loja:has-text("Pet do Teste")'); ok(true, 'loja nova já nasce aparecendo na cidade');
  await d2.click('[data-a=aba][data-v=loja]'); await d2.uncheck('[name=na_lista]'); await d2.click('form[data-form=loja] button'); await d2.waitForSelector('#toast:has-text("Salvo")');
  await v.reload(); await v.waitForSelector('#lojas'); ok(await v.locator('a.loja:has-text("Pet do Teste")').count() === 0, 'dono consegue sair da página da cidade'); await d2.waitForTimeout(4500);
  await d2.check('[name=na_lista]'); await d2.click('form[data-form=loja] button'); await d2.waitForSelector('#toast:has-text("Salvo")');
  await v.reload(); await v.click('a.loja:has-text("Pet do Teste")'); await v.waitForSelector('text=Do que vamos cuidar'); ok(true, 'cliente escolhe o negócio na página da cidade');
  await v.goto(base + '?quero'); await v.fill('[name=negocio]', 'Barbearia São João'); await v.selectOption('[name=ramo]', 'barbearia'); await v.fill('[name=contato]', 'João'); await v.fill('[name=fone]', '16955550000'); await v.click('form button');
  await v.waitForSelector('text=Recebemos!'); ok(true, 'envio do "Quero usar"'); await foto(v, 'q1');
  ok(await v.evaluate(async () => (await db.from('interessados').select('*')).error !== null), 'visitante não lê os pedidos');
  await dono.click('[data-a=aba][data-v=agenda]'); await dono.click('[data-a=aba][data-v=novo]'); await dono.waitForSelector('text=Quero usar (1)'); await foto(dono, 'q2');
  await dono.click('[data-a=usaLead]'); ok(await dono.inputValue('form[data-form=novo] [name=slug]') === 'barbearia-sao-joao', 'dados do pedido preenchem o cadastro');
  await dono.fill('form[data-form=novo] [name=email]', 'joao@teste.com'); await dono.click('form[data-form=novo] button'); await dono.waitForSelector('text=Acesso criado');
  await dono.click('[data-a=aba][data-v=novo]'); ok(await dono.locator('text=Quero usar (').count() === 0, 'pedido atendido sai da lista');
  // ramos: texto livre em "Outro serviço" e ramos criados pelo administrador
  await dono.click('[data-a=aba][data-v=novo]'); await dono.fill('form[data-form=ramo] [name=nome]', 'Oficina'); await dono.click('form[data-form=ramo] button');
  await dono.waitForSelector('#toast:has-text("Ramo adicionado")'); ok(true, 'admin cria um ramo');
  await v.goto(base + '?quero');
  ok((await v.locator('[name=ramo] option:not([disabled])').allTextContents()).join() === 'Lava-rápido,Pet shop,Barbearia,Oficina,Outro serviço', 'o formulário mostra o ramo novo');
  ok(await v.locator('[name=ramoOutro]').isHidden(), 'campo "qual serviço" começa escondido');
  await v.selectOption('[name=ramo]', 'outro'); await v.fill('[name=ramoOutro]', 'Estética'); await v.fill('[name=negocio]', 'Bela'); await v.fill('[name=contato]', 'Lia'); await v.fill('[name=fone]', '16944440000'); await v.click('form button');
  await v.waitForSelector('text=Recebemos!');
  await dono.click('[data-a=aba][data-v=agenda]'); await dono.click('[data-a=aba][data-v=novo]'); await dono.waitForSelector('text=Estética'); ok(true, 'o serviço digitado chega ao administrador');
  await dono.click('[data-a=usaLead]'); ok(await dono.inputValue('form[data-form=novo] [name=ramo]') === 'Estética', 'o serviço digitado vai para o cadastro');
  ok(await v.evaluate(async () => (await db.from('ramos').insert({ nome: 'Invasor' })).error !== null), 'visitante não cria ramos');
  // resultados, lembrete, mensalidade, cartaz e rodapé
  await dono.setViewportSize({ width: 390, height: 844 });
  await dono.selectOption('#troca', { label: 'Lava do Piloto' });
  await dono.click('[data-a=aba][data-v=resultados]'); await dono.waitForSelector('.destaque'); await dono.click('[data-a=periodo][data-v=mes]');
  ok((await dono.textContent('.destaque .big')).includes('40'), 'resultados somam o valor recebido no mês'); await foto(dono, 'res');
  ok(await dono.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'resultados cabem no celular');
  await dono.evaluate(async () => { const s = D.serv[0]; const ini = mais(diaISO(), 1) + 'T17:00:00-03:00';
    const c = await db.rpc('agendar', { p_slug: D.loja.slug, p_servico: D.serv.find(x => x.minutos <= 60).id, p_inicio: ini, p_nome: 'Fê Lembrete', p_fone: '16922220000' });
    await db.from('agendamentos').update({ status: 'marcado' }).eq('codigo', c.data); });
  await dono.click('[data-a=aba][data-v=agenda]'); await dono.click('[data-a=filtro][data-v=hoje]'); await dono.waitForSelector('text=para lembrar'); await dono.click('[data-a=filtro][data-v=amanha] >> nth=0');
  const lembrete = dono.locator('.lembra a:has-text("Lembrar")').first(); await lembrete.waitFor();
  ok((await lembrete.getAttribute('href')).includes('wa.me/5516922220000'), 'lembrete abre o WhatsApp do cliente');
  const [aba] = await Promise.all([dono.context().waitForEvent('page'), lembrete.click()]); await aba.close();
  await dono.waitForSelector('text=Lembrete enviado'); ok(true, 'marca o lembrete como enviado');
  await dono.click('[data-a=aba][data-v=loja]'); await dono.waitForSelector('text=Mensalidade');
  await dono.fill('form[data-form=mensalidade] [name=fone]', '16999998888'); await dono.click('[data-a=recebi]'); await dono.waitForSelector('#toast:has-text("Mensalidade salva")');
  ok(await dono.locator('form[data-form=mensalidade] .tag').textContent() === 'em dia', 'registra o mês pago');
  await dono.click('[data-a=aba][data-v=novo]'); await dono.waitForSelector('text=Mensalidades'); ok((await dono.textContent('#app')).includes('R$ 59 em dia'), 'soma as mensalidades em dia');
  ok(await d2.evaluate(async () => ((await db.from('mensalidades').select('*')).data || []).length === 0), 'dono não vê mensalidades');
  const cz = await nova(); await cz.goto(base + '?cartaz=lava-piloto'); await cz.waitForSelector('.qr svg'); await foto(cz, 'qr'); ok(true, 'cartaz com QR code');
  await cz.goto(base + '?n=lava-piloto'); ok((await cz.locator('text=Quero para o meu negócio').count()) === 0 && (await cz.locator('.loja-nome b').count()) === 1, 'cliente vê o nome da loja e nenhuma chamada para dono');
  // galeria de todas as telas, para conferir o alinhamento
  if (fotos) for (const [sufixo, w, h] of [['m', 390, 844], ['d', 1440, 900]]) {
    const g = await nova(); await g.setViewportSize({ width: w, height: h });
    const tira = async n => { await g.waitForTimeout(350); await g.screenshot({ path: fotos + '/g-' + n + '-' + sufixo + '.png', fullPage: true }); };
    await g.goto(base); await g.waitForSelector('form'); await tira('1login');
    await g.fill('[name=email]', 'admin@teste.com'); await g.fill('[name=senha]', 'senha-de-teste'); await g.click('form button'); await g.waitForSelector('.abas');
    await g.selectOption('#troca', { label: 'Lava do Piloto' }); await g.click('[data-a=filtro][data-v=amanha] >> nth=0'); await g.waitForTimeout(400); await g.locator('.abre').first().click(); await tira('2agenda');
    for (const [aba, n] of [['servicos', '3servicos'], ['resultados', '4resultados'], ['loja', '5loja'], ['novo', '6novo']]) { await g.click(`[data-a=aba][data-v=${aba}]`); await g.waitForTimeout(500); await tira(n); }
    const c = await nova(); await c.setViewportSize({ width: w, height: h });
    const tc = async n => { await c.waitForTimeout(350); await c.screenshot({ path: fotos + '/g-' + n + '-' + sufixo + '.png', fullPage: true }); };
    await c.goto(base + '?n=lava-piloto'); await c.waitForSelector('.passos'); await tc('7cliente');
    await c.click('text=Continuar'); await c.click('[data-a=dia] >> text=Amanhã'); await c.locator('.slots button').first().click(); await c.click('text=Continuar'); await tc('8dados');
    await c.goto(base + '?quero'); await c.waitForSelector('form'); await tc('9quero');
  }
  await cli.goto(base + '?n=lava-piloto'); await cli.waitForSelector('.passos');
  await cli.click('.lema'); await cli.waitForSelector('.passos'); ok(await cli.locator('[name=senha]').count() === 0, 'slogan na tela do cliente volta para o agendamento');
  ok((await cli.getAttribute('a:has-text("Indicar para um amigo")', 'href')).includes('wa.me/?text='), 'cliente indica a loja para um amigo');
  await cli.goto(base + '?quero'); await cli.click('.lema'); await cli.waitForSelector('[name=senha]'); ok(true, 'fora da loja o slogan leva à entrada');
  await dono.goto(base + '?n=lava-piloto'); await dono.waitForSelector('.passos'); await dono.click('.logo'); await dono.waitForSelector('.passos'); ok(await dono.locator('.abas').count() === 0, 'logo na tela do cliente não abre o painel, mesmo para quem está logado'); await dono.goto(base);
  await cli.goto(base + '?quero'); await cli.waitForSelector('form'); await cli.click('.logo'); await cli.waitForSelector('.passos'); ok(true, 'logo volta para o agendamento do negócio');
  await dono.click('.logo'); await dono.waitForSelector('.abas'); ok(true, 'logo leva o dono ao painel');
  // meus horários, aparência e endereço do link
  await cli.goto(base + '?n=lava-piloto'); await cli.click('a.meus'); await cli.waitForSelector('a.loja'); await foto(cli, 'meus');
  ok(/protocolo \d{4}/.test(await cli.textContent('.lista')), 'cliente vê os horários dele com protocolo em sequência');
  await dono.click('[data-a=aba][data-v=loja]'); await dono.selectOption('#troca', { label: 'Lava do Piloto' }); await dono.click('[data-a=aba][data-v=loja]');
  const vis = dono.locator('form[data-form=visual]');
  await vis.locator('[name=slug]').fill('lava-do-ze'); await vis.locator('[name=recado]').fill('Venha tomar um café'); await vis.locator('.chips label', { hasText: 'Escura' }).click(); await vis.locator('button.go').click();
  await dono.waitForSelector('#toast:has-text("Salvo")');
  await cli.goto(base + '?n=lava-piloto'); await cli.waitForSelector('text=Venha tomar um café'); ok(true, 'link antigo continua abrindo e mostra a frase');
  ok(await cli.evaluate(() => document.documentElement.dataset.theme) === 'dark', 'cliente vê a aparência escolhida pelo negócio');
  await cli.click('[data-a=temaCli]'); ok(await cli.evaluate(() => document.documentElement.dataset.theme) === 'light', 'cliente pode trocar para tela clara');
  await foto(cli, 'cli-novo');
  await cli.goto(base + '?n=lava-do-ze#h=' + await cli.evaluate(() => JSON.parse(localStorage.getItem('mc-meus'))[0])); await cli.waitForSelector('a.meus'); ok(true, 'endereço novo funciona');
  // capa da loja, contatos, próximo horário e linha do tempo
  await vis.locator('[name=endereco]').fill('Rua Um, 10, Centro'); await vis.locator('[name=fone]').fill('(16) 99999-0000'); await vis.locator('button.go').click(); await dono.waitForSelector('#toast:has-text("Salvo")');
  await cli.goto(base + '?n=lava-do-ze'); await cli.waitForSelector('.capa .sit'); ok((await cli.getAttribute('.contatos a', 'href')) === 'https://wa.me/5516999990000', 'cliente vê situação, endereço e WhatsApp da loja');
  ok(await cli.locator('text=Como chegar').count() === 1, 'cliente tem o caminho até a loja');
  await cli.click('text=Continuar'); ok(await cli.locator('.faixa button').count() === 14, 'faixa com os próximos 14 dias'); await cli.locator('[data-a=dia] >> text=Amanhã').click(); await cli.locator('.slots button').first().waitFor(); await foto(cli, 'dias');
  await cli.click('[data-a=dia] >> text=Amanhã'); await cli.locator('.slots button').first().click(); await cli.click('text=Continuar'); await cli.waitForSelector('.resumo'); await foto(cli, 'resumo');
  await cli.fill('#nome', 'Lia Retorno'); await cli.fill('#fone', '16977771234'); await cli.click('[data-a=marcar]'); await cli.waitForSelector('.tempo'); await foto(cli, 'tempo');
  ok((await cli.getAttribute('a:has-text("calendário")', 'href')).includes('calendar.google.com'), 'cliente pode pôr no calendário');
  await cli.goto(base + '?n=lava-do-ze'); await cli.waitForSelector('a.proximo'); ok(true, 'próximo horário aparece no topo'); await foto(cli, 'capa');
  // agenda em linha do tempo e encaixe
  await dono.click('[data-a=aba][data-v=agenda]'); await dono.click('.filtros [data-v=amanha]'); await dono.waitForSelector('button.vago'); ok(true, 'dia mostra os horários livres');
  await dono.locator('button.vago').last().click(); await dono.setViewportSize({ width: 390, height: 844 }); await dono.focus('form[data-form=encaixe] [name=nome]'); ok(!(await dono.locator('.pe').isVisible()), 'barra de abas sai da frente enquanto digita'); await foto(dono, 'encaixe'); await dono.fill('form[data-form=encaixe] [name=nome]', 'Zeca Balcão'); await dono.click('form[data-form=encaixe] button.go');
  await dono.waitForSelector('#toast:has-text("Encaixado")'); await dono.waitForSelector('.dia .ag:has-text("Zeca Balcão")'); ok(true, 'dono encaixa cliente sem telefone');
  ok(await dono.locator('.ag:has-text("Zeca Balcão") .zap').count() === 0, 'sem telefone não há botão de WhatsApp'); await foto(dono, 'linha');
  // logo e cor da loja
  await dono.click('[data-a=aba][data-v=loja]');
  await dono.setInputFiles('#logoArq', require('path').join(__dirname, '../../../app/pwa-512.png')); await dono.waitForSelector('#previa img');
  await dono.click('.cores label[title=Verde]'); await dono.click('form[data-form=visual] button.go'); await dono.waitForSelector('#toast:has-text("Salvo")'); await dono.waitForSelector('#previa img'); await foto(dono, 'marca-dono');
  await cli.goto(base + '?n=lava-do-ze'); await cli.waitForSelector('.capa>img'); ok(true, 'cliente vê a logo da loja');
  ok((await cli.evaluate(() => getComputedStyle(document.querySelector('header')).backgroundColor)) === 'rgb(31, 95, 74)', 'topo do cliente usa a cor da loja'); await foto(cli, 'marca-cli');
  ok((await dono.evaluate(() => getComputedStyle(document.querySelector('header')).backgroundColor)) === 'rgb(43, 42, 74)', 'painel do dono continua na cor marquey');
  // remarcar com um toque
  await cli.goto(base + '?n=lava-do-ze'); await cli.click('text=Continuar'); await cli.click('[data-a=dia] >> text=Amanhã'); await cli.locator('.slots button').nth(4).click(); await cli.click('text=Continuar');
  await cli.fill('#nome', 'Rita Muda'); await cli.fill('#fone', '16955554444'); await cli.click('[data-a=marcar]'); await cli.waitForSelector('.tempo');
  const protoAntes = await cli.textContent('.proto b');
  await cli.click('[data-a=remarcar]'); await cli.waitForSelector('.folhaform[aria-label=Remarcar]'); ok(true, 'remarcar abre em janela'); await cli.locator('[data-a=rdia]:not([disabled])').nth(8).click(); await cli.locator('[data-a=rhora]').first().click(); await foto(cli, 'remarcar');
  await cli.click('[data-a=rsalva]'); await cli.waitForSelector('#toast:has-text("remarcado")'); ok(await cli.textContent('.proto b') === protoAntes, 'cliente remarca e mantém o protocolo');
  await dono.click('[data-a=aba][data-v=agenda]'); await dono.click('.filtros [data-v=sete]'); await dono.waitForSelector('.ag:has-text("Rita Muda") >> text=Cliente remarcou'); ok(true, 'dono vê que o horário mudou');
  // Chrome do iPhone: barra e janela seguem a área visível
  const crios = await dono.context().browser().newContext({ viewport: { width: 390, height: 700 }, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/150.0 Mobile/15E148 Safari/604.1' });
  const ch = await crios.newPage(); await ch.goto(base + '?n=lava-do-ze'); await ch.waitForSelector('.pe');
  const pe = await ch.locator('.pe').boundingBox(); ok(Math.abs(pe.y + pe.height - 700) < 2, 'no Chrome do iPhone a barra termina no fim da área visível'); await crios.close();
  await dono.click('[data-a=aba][data-v=agenda]'); await dono.click('.filtros [data-v=amanha]'); await dono.locator('button.vago').last().click();
  await dono.setViewportSize({ width: 390, height: 420 }); await dono.waitForTimeout(500);
  const jan = await dono.locator('.folhaform .card').boundingBox(); ok(jan.y >= 0, 'com pouco espaço a janela começa dentro da tela');
  await dono.click('[data-a=encaixe][data-v=""]'); await dono.setViewportSize({ width: 390, height: 844 });
  // guardar o link, pedir à loja e o dono achar o cliente
  await cli.goto(base + '?n=lava-do-ze'); await cli.waitForSelector('.pedelink');
  ok((await cli.getAttribute('.pedelink', 'href')).startsWith('https://wa.me/5516999990000?text='), 'cliente pede o link à loja pelo WhatsApp');
  await cli.goto(base + '?n=lava-do-ze'); await cli.click('a.proximo'); await cli.waitForSelector('text=Guardar no meu WhatsApp');
  const guarda = decodeURIComponent(await cli.getAttribute('a:has-text("Guardar no meu WhatsApp")', 'href'));
  ok(/wa\.me\/55\d{10,11}\?/.test(guarda) && guarda.includes('?c='), 'cliente guarda o link no próprio WhatsApp');
  await dono.click('[data-a=aba][data-v=agenda]'); await dono.fill('#achaCliente', 'rita'); await dono.waitForSelector('#achados .ag:has-text("Rita Muda")'); ok(true, 'dono acha o cliente pelo nome');
  await dono.fill('#achaCliente', '5555 4444'); await dono.waitForSelector('#achados .ag:has-text("Rita Muda")'); ok(true, 'dono acha o cliente pelo WhatsApp');
  await dono.click('#achados .ag:has-text("Rita Muda") .abre'); await dono.waitForSelector('#achados .zap'); ok(true, 'resultado abre com o botão de WhatsApp'); await foto(dono, 'busca');
  await dono.fill('#achaCliente', ''); await dono.waitForFunction(() => !document.querySelector('#achados').innerHTML); ok(true, 'busca vazia some');
  // excluir serviço
  await dono.evaluate(() => document.activeElement.blur()); await dono.waitForTimeout(500);
  await dono.click('[data-a=aba][data-v=servicos]');
  if (!(await dono.locator('.serv:has-text("Lavagem pesada")').count())) { const n = await janelaServico(); await n.locator('[name=nome]').fill('Lavagem pesada'); await n.locator('[name=preco]').fill('200'); await n.locator('button.go').click(); await dono.waitForSelector('.serv:has-text("Lavagem pesada")'); }
  const qtd = await dono.locator('.serv').count();
  await dono.locator('.serv:has-text("Lavagem pesada")').first().click(); await dono.waitForSelector('.folhaform[aria-label="Editar serviço"]'); ok(true, 'editar abre em janela'); await dono.waitForTimeout(400); await foto(dono, 'editar');
  await dono.click('.folhaform [data-a=querExcluir]'); await dono.waitForSelector('.folhaform[aria-label="Excluir serviço"]'); await dono.waitForTimeout(400); await foto(dono, 'excluir');
  await dono.click('[data-a=excluiServico]'); await dono.waitForSelector('#toast:has-text("excluído")');
  ok(await dono.locator('.serv').count() === qtd - 1, 'dono exclui um serviço');
  // excluir a categoria criada pela loja leva junto os serviços dela
  const n2 = await janelaServico(); await n2.locator('[name=nome]').fill('Carro de fora'); await n2.locator('.chips label', { hasText: '+ Nova' }).click(); await n2.locator('[name=tipoNovo]').fill('Teste dois'); await n2.locator('[name=preco]').fill('10'); await n2.locator('button.go').click();
  await dono.waitForSelector('.titulocat:has-text("Teste dois")'); await dono.click('[data-a=querExcluirCat][data-v="Teste dois"]'); await dono.waitForSelector('.folhaform:has-text("Carro de fora")'); await dono.click('[data-a=excluiCat]');
  await dono.waitForSelector('#toast:has-text("Categoria excluída")'); ok(await dono.locator('.serv:has-text("Carro de fora")').count() === 0 && await dono.locator('text=Teste dois').count() === 0, 'dono exclui a categoria com os serviços dela');
  // meus horários: lugares onde já marcou e outros da cidade
  await cli.goto(base + '?meus&n=lava-do-ze'); await cli.waitForSelector('.card.lugar'); await foto(cli, 'lugares');
  ok(await cli.locator('.card.lugar:has-text("Lava do Piloto")').count() === 1, 'cada lugar aparece uma vez em Onde você já marcou');
  await cli.click('.card.lugar:has-text("Lava do Piloto")'); await cli.waitForSelector('.passos'); ok(true, 'marcar de novo abre o agendamento do lugar');
  await cli.goto(base + '?meus&n=lava-do-ze'); await cli.waitForSelector('.card.lugar'); ok(await cli.locator('text=Ver outros lugares').count() === 1, 'há outros lugares para conhecer');
  await cli.evaluate(() => localStorage.setItem('mc-meus', JSON.stringify(JSON.parse(localStorage.getItem('mc-meus')).slice(0, 1))));
  await cli.goto(base + '?meus&n=lava-do-ze'); await cli.click('text=Ver outros lugares'); await cli.waitForSelector('a.loja:has-text("Pet do Teste")');
  ok(await cli.locator('text=Quero usar o marquey').count() === 0 && await cli.locator('text=Meus horários').count() === 1, 'na lista da cidade o cliente não vê convite para donos e consegue voltar');
  // agendamento pela página da cidade aparece nos resultados da loja
  const nc = await nova(); await nc.goto(base + '?cidade'); await nc.click('a.loja:has-text("Lava do Piloto")'); await nc.click('text=Continuar'); await nc.click('[data-a=dia] >> text=Amanhã'); await nc.locator('.slots button').first().click(); await nc.click('text=Continuar');
  await nc.fill('#nome', 'Nina Cidade'); await nc.fill('#fone', '16912121212'); await nc.click('button:has-text("Marcar horário")'); await nc.waitForSelector('text=protocolo'); await nc.waitForTimeout(800);
  await dono.goto(base); await dono.waitForSelector('.abas'); await dono.selectOption('#troca', { label: 'Lava do Piloto' }); await dono.click('[data-a=aba][data-v=resultados]'); await dono.waitForSelector('.cidade'); await dono.click('[data-a=periodo][data-v=mes]'); await dono.waitForTimeout(800); await foto(dono, 'cidade-res');
  ok((await dono.locator('.cidade .doisnum b').allTextContents()).slice(0, 2).join() === '1,1', 'resultados mostram o cliente novo que veio pela cidade');
  await cli.goto(base + '?n=nao-existe'); await cli.waitForSelector('text=Negócio não encontrado'); ok(true, 'link errado mostra aviso');
  ok(!erros.length, 'sem erros na página ' + erros.join(' | '));
  await b.close();
})().catch(e => { console.log('FALHOU:', e.message.split('\n').slice(0, 4).join(' ')); process.exit(1); });
