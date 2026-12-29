-- Motivo de cancelamento e aviso ao dono. Pode rodar mais de uma vez.
alter table agendamentos
  add column if not exists motivo_cancelamento text,
  add column if not exists cancelado_por text check (cancelado_por in ('cliente','dono')),
  add column if not exists cancel_visto boolean not null default false;

drop function if exists cancelar(uuid);
create or replace function cancelar(p_codigo uuid, p_motivo text default null) returns boolean language plpgsql security definer set search_path = public as $$
begin
  update agendamentos set status = 'cancelado', cancelado_por = 'cliente', cancel_visto = false,
    motivo_cancelamento = nullif(left(trim(p_motivo), 160), '')
  where codigo = p_codigo and status in ('pedido','marcado');
  return found;
end $$;

create or replace function acompanhar(p_codigo uuid) returns json language sql stable security definer set search_path = public as $$
  select json_build_object('negocio', n.nome, 'servico', s.nome, 'inicio', a.inicio, 'status', a.status, 'preco', a.preco,
    'previsao', a.comecou_em + (a.fim - a.inicio), 'motivo', a.motivo_cancelamento, 'cancelado_por', a.cancelado_por)
  from agendamentos a join negocios n on n.id = a.negocio_id join servicos s on s.id = a.servico_id
  where a.codigo = p_codigo $$;

revoke execute on function cancelar(uuid, text), acompanhar(uuid) from public;
grant execute on function cancelar(uuid, text), acompanhar(uuid) to anon, authenticated;
