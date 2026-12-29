-- Ramos extras, criados pelo administrador. Pode rodar mais de uma vez.
create table if not exists ramos (nome text primary key check (length(nome) between 2 and 29));
alter table ramos enable row level security;
revoke all on ramos from anon, authenticated;
grant select on ramos to anon, authenticated;
grant insert, delete on ramos to authenticated;
drop policy if exists ver on ramos;
create policy ver on ramos for select to anon, authenticated using (true);
drop policy if exists admin_muda on ramos;
create policy admin_muda on ramos for all to authenticated using (eh_admin()) with check (eh_admin());
