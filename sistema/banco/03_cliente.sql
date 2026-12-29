-- O que o cliente pode fazer sem senha.
create function vitrine(p_slug text) returns json language sql stable security definer set search_path = public as $$
  select json_build_object('nome', n.nome, 'ramo', n.ramo,
    'servicos', (select coalesce(json_agg(json_build_object('id', s.id, 'nome', s.nome, 'tipo', s.tipo, 'preco', s.preco, 'minutos', s.minutos) order by s.preco), '[]')
                 from servicos s where s.negocio_id = n.id and s.ativo))
  from negocios n where n.slug = p_slug and n.ativo $$;

create function horarios_livres(p_slug text, p_servico uuid, p_dia date)
returns setof timestamptz language sql stable security definer set search_path = public as $$
  select t.ini
  from negocios n
  join servicos s on s.negocio_id = n.id and s.id = p_servico and s.ativo
  cross join lateral (
    select (g at time zone n.fuso) as ini, make_interval(mins => s.minutos) as dur
    from generate_series(p_dia + n.abre, p_dia + n.fecha - make_interval(mins => s.minutos), interval '30 minutes') g
  ) t
  where n.slug = p_slug and n.ativo
    and extract(dow from p_dia)::int = any(n.dias_abertos)
    and p_dia <= current_date + 60
    and not exists (select 1 from datas_fechadas f where f.negocio_id = n.id and f.dia = p_dia)
    and t.ini > now()
    -- em nenhum momento do atendimento as vagas podem estar todas ocupadas
    and not exists (
      select 1 from generate_series(t.ini, t.ini + t.dur - interval '1 minute', interval '5 minutes') m
      where (select count(*) from agendamentos a where a.negocio_id = n.id
             and a.status not in ('cancelado','entregue') and a.inicio <= m and a.fim > m) >= n.vagas)
  order by 1 $$;

create function agendar(p_slug text, p_servico uuid, p_inicio timestamptz, p_nome text, p_fone text)
returns uuid language plpgsql security definer set search_path = public as $$
declare n negocios; s servicos; c uuid;
begin
  select * into n from negocios where slug = p_slug and ativo;
  if not found then raise exception 'Negócio não encontrado'; end if;
  -- um pedido por vez em cada negócio: dois clientes não pegam a mesma vaga
  perform pg_advisory_xact_lock(hashtext(n.id::text));
  select * into s from servicos where id = p_servico and negocio_id = n.id and ativo;
  if not found then raise exception 'Serviço não encontrado'; end if;
  if (select count(*) from agendamentos where negocio_id = n.id and cliente_fone = p_fone
      and status in ('pedido','marcado') and inicio > now()) >= 3
  then raise exception 'Você já tem horários marcados'; end if;
  if not exists (select 1 from horarios_livres(p_slug, p_servico, (p_inicio at time zone n.fuso)::date) h where h = p_inicio)
  then raise exception 'Esse horário não está mais livre'; end if;
  insert into agendamentos (negocio_id, servico_id, cliente_nome, cliente_fone, inicio, fim, preco, status)
  values (n.id, s.id, trim(p_nome), p_fone, p_inicio, p_inicio + make_interval(mins => s.minutos), s.preco,
          case when n.confirma_sozinho then 'marcado' else 'pedido' end)
  returning codigo into c;
  return c;
end $$;

create function acompanhar(p_codigo uuid) returns json language sql stable security definer set search_path = public as $$
  select json_build_object('negocio', n.nome, 'servico', s.nome, 'inicio', a.inicio, 'status', a.status, 'preco', a.preco,
    'previsao', a.comecou_em + (a.fim - a.inicio))
  from agendamentos a join negocios n on n.id = a.negocio_id join servicos s on s.id = a.servico_id
  where a.codigo = p_codigo $$;

create function cancelar(p_codigo uuid) returns boolean language plpgsql security definer set search_path = public as $$
begin
  update agendamentos set status = 'cancelado' where codigo = p_codigo and status in ('pedido','marcado');
  return found;
end $$;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function eh_admin(), meu_negocio(uuid) to authenticated;
grant execute on function vitrine(text), horarios_livres(text,uuid,date), agendar(text,uuid,timestamptz,text,text), acompanhar(uuid), cancelar(uuid) to anon, authenticated;
