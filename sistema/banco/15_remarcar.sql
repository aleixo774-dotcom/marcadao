-- O cliente muda o dia ou a hora do próprio horário, mantendo o mesmo protocolo.
alter table agendamentos add column if not exists remarcado_de timestamptz;

-- como horarios_livres, mas sem contar o horário que está sendo remarcado
create or replace function horarios_para_remarcar(p_codigo uuid, p_dia date)
returns setof timestamptz language sql stable security definer set search_path = public as $$
  select t.ini
  from agendamentos eu
  join negocios n on n.id = eu.negocio_id and n.ativo
  cross join lateral (
    select (g at time zone n.fuso) as ini, (eu.fim - eu.inicio) as dur
    from generate_series(p_dia + n.abre, p_dia + n.fecha - least(eu.fim - eu.inicio, n.fecha - n.abre), interval '30 minutes') g
  ) t
  where eu.codigo = p_codigo and eu.status in ('pedido','marcado') and eu.inicio > now()
    and extract(dow from p_dia)::int = any(n.dias_abertos)
    and p_dia <= current_date + 60
    and not exists (select 1 from datas_fechadas f where f.negocio_id = n.id and f.dia = p_dia)
    and t.ini > now() and t.ini <> eu.inicio
    and not exists (
      select 1 from generate_series(t.ini, t.ini + t.dur - interval '1 minute', interval '5 minutes') m
      where (select count(*) from agendamentos a where a.negocio_id = n.id and a.id <> eu.id
             and a.status not in ('cancelado','entregue') and a.inicio <= m and a.fim > m) >= n.vagas)
  order by 1 $$;

create or replace function remarcar(p_codigo uuid, p_inicio timestamptz)
returns boolean language plpgsql security definer set search_path = public as $$
declare a agendamentos; n negocios;
begin
  select * into a from agendamentos where codigo = p_codigo;
  if not found then return false; end if;
  perform pg_advisory_xact_lock(hashtext(a.negocio_id::text));
  select * into a from agendamentos where codigo = p_codigo;
  if a.status not in ('pedido','marcado') or a.inicio <= now() then return false; end if;
  select * into n from negocios where id = a.negocio_id;
  if not exists (select 1 from horarios_para_remarcar(p_codigo, (p_inicio at time zone n.fuso)::date) h where h = p_inicio)
  then raise exception 'Esse horário não está mais livre'; end if;
  update agendamentos set inicio = p_inicio, fim = p_inicio + (a.fim - a.inicio), remarcado_de = a.inicio,
    status = case when n.confirma_sozinho then 'marcado' else 'pedido' end, avisou_novo = false
  where id = a.id;
  return true;
end $$;
revoke execute on function horarios_para_remarcar(uuid,date), remarcar(uuid,timestamptz) from public;
grant execute on function horarios_para_remarcar(uuid,date), remarcar(uuid,timestamptz) to anon, authenticated;
