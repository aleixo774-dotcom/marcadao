-- De onde veio o agendamento: 'cidade_novo' = pela página da cidade, primeira vez na loja; 'cidade' = já era cliente.
alter table agendamentos add column if not exists origem text check (origem in ('cidade','cidade_novo'));

create or replace function marcar_origem(p_codigo uuid) returns void language sql security definer set search_path = public as $$
  update agendamentos a set origem = case when exists (select 1 from agendamentos o where o.negocio_id = a.negocio_id and o.id <> a.id and o.cliente_fone = a.cliente_fone)
    then 'cidade' else 'cidade_novo' end
  where a.codigo = p_codigo and a.origem is null and a.criado_em > now() - interval '5 minutes' $$;
revoke execute on function marcar_origem(uuid) from public;
grant execute on function marcar_origem(uuid) to anon, authenticated;
