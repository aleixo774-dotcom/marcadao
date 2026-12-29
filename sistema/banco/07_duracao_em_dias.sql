-- Serviços de até 30 dias (o carro ou o pet fica no local). Pode rodar mais de uma vez.
alter table servicos drop constraint if exists servicos_minutos_check;
alter table servicos add constraint servicos_minutos_check check (minutos between 5 and 43200);

create or replace function horarios_livres(p_slug text, p_servico uuid, p_dia date)
returns setof timestamptz language sql stable security definer set search_path = public as $$
  select t.ini
  from negocios n
  join servicos s on s.negocio_id = n.id and s.id = p_servico and s.ativo
  cross join lateral (
    select (g at time zone n.fuso) as ini, make_interval(mins => s.minutos) as dur
    -- até um dia, o serviço precisa terminar antes de fechar; com dias, basta entregar com a loja aberta
    from generate_series(p_dia + n.abre, p_dia + n.fecha - make_interval(mins => case when s.minutos < 1440 then s.minutos else 30 end), interval '30 minutes') g
  ) t
  where n.slug = p_slug and n.ativo
    and extract(dow from p_dia)::int = any(n.dias_abertos)
    and p_dia <= current_date + 60
    and not exists (select 1 from datas_fechadas f where f.negocio_id = n.id and f.dia = p_dia)
    and t.ini > now()
    -- a lotação só muda quando alguém começa: basta conferir nesses momentos
    and not exists (
      select 1 from (
        select t.ini as m
        union select a.inicio from agendamentos a where a.negocio_id = n.id and a.inicio > t.ini and a.inicio < t.ini + t.dur
      ) momentos
      where (select count(*) from agendamentos a where a.negocio_id = n.id
             and a.status not in ('cancelado','entregue') and a.inicio <= momentos.m and a.fim > momentos.m) >= n.vagas)
  order by 1 $$;
