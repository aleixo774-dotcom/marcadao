-- Encaixe: o dono anota quem chegou sem marcar. Telefone é opcional só neste caso (agendar continua exigindo).
alter table agendamentos alter column cliente_fone drop not null;

create or replace function encaixar(p_negocio uuid, p_servico uuid, p_inicio timestamptz, p_nome text, p_fone text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare n negocios; s servicos; f timestamptz; novo uuid;
begin
  if not coalesce(meu_negocio(p_negocio), false) then raise exception 'Sem permissão'; end if;
  perform pg_advisory_xact_lock(hashtext(p_negocio::text));
  select * into n from negocios where id = p_negocio;
  select * into s from servicos where id = p_servico and negocio_id = p_negocio;
  if not found then raise exception 'Serviço não encontrado'; end if;
  f := p_inicio + make_interval(mins => s.minutos);
  if exists (select 1 from generate_series(p_inicio, f - interval '1 minute', interval '5 minutes') m
    where (select count(*) from agendamentos a where a.negocio_id = n.id
           and a.status not in ('cancelado','entregue') and a.inicio <= m and a.fim > m) >= n.vagas)
  then raise exception 'Não cabe: o horário já está ocupado'; end if;
  insert into agendamentos (negocio_id, servico_id, cliente_nome, cliente_fone, inicio, fim, preco, status)
  values (n.id, s.id, trim(p_nome), nullif(p_fone, ''), p_inicio, f, s.preco, 'marcado')
  returning id into novo;
  return novo;
end $$;
revoke execute on function encaixar(uuid,uuid,timestamptz,text,text) from public, anon;
grant execute on function encaixar(uuid,uuid,timestamptz,text,text) to authenticated;

-- o pedido feito pelo link continua precisando de telefone
create or replace function agendar(p_slug text, p_servico uuid, p_inicio timestamptz, p_nome text, p_fone text)
returns uuid language plpgsql security definer set search_path = public as $$
declare n negocios; s servicos; c uuid;
begin
  if p_fone is null then raise exception 'Digite o WhatsApp com DDD'; end if;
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
