-- O que o cliente precisa para se localizar: funcionamento, endereço e WhatsApp da loja.
alter table negocios
  add column if not exists endereco text check (length(endereco) <= 120),
  add column if not exists fone text check (fone ~ '^[0-9]{10,11}$');

create or replace function vitrine(p_slug text) returns json language sql stable security definer set search_path = public as $$
  select json_build_object('nome', n.nome, 'ramo', n.ramo, 'slug', n.slug, 'tema', n.tema, 'recado', n.recado,
    'abre', n.abre, 'fecha', n.fecha, 'dias_abertos', n.dias_abertos, 'endereco', n.endereco, 'fone', n.fone,
    'fechadas', (select coalesce(json_agg(f.dia), '[]') from datas_fechadas f where f.negocio_id = n.id and f.dia >= current_date - 1),
    'servicos', (select coalesce(json_agg(json_build_object('id', s.id, 'nome', s.nome, 'tipo', s.tipo, 'preco', s.preco, 'minutos', s.minutos) order by s.preco), '[]')
                 from servicos s where s.negocio_id = n.id and s.ativo))
  from negocios n where (n.slug = p_slug or p_slug = any(n.slugs_antigos)) and n.ativo
  order by (n.slug = p_slug) desc limit 1 $$;

create or replace function acompanhar(p_codigo uuid) returns json language sql stable security definer set search_path = public as $$
  select json_build_object('negocio', n.nome, 'slug', n.slug, 'tema', n.tema, 'numero', a.numero, 'servico', s.nome, 'inicio', a.inicio, 'fim', a.fim, 'status', a.status, 'preco', a.preco,
    'endereco', n.endereco, 'fone', n.fone,
    'previsao', a.comecou_em + (a.fim - a.inicio), 'motivo', a.motivo_cancelamento, 'cancelado_por', a.cancelado_por)
  from agendamentos a join negocios n on n.id = a.negocio_id join servicos s on s.id = a.servico_id
  where a.codigo = p_codigo $$;
