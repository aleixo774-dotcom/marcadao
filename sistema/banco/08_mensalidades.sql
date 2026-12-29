-- Controle de mensalidades, visível só para o administrador. Pode rodar mais de uma vez.
create table if not exists mensalidades (
  negocio_id uuid primary key references negocios(id) on delete cascade,
  valor numeric(10,2) not null default 59 check (valor >= 0),
  pago_ate date,
  fone text check (fone ~ '^\d{10,11}$')
);
alter table mensalidades enable row level security;
revoke all on mensalidades from anon, authenticated;
grant select, insert, update on mensalidades to authenticated;
drop policy if exists so_admin on mensalidades;
create policy so_admin on mensalidades for all to authenticated using (eh_admin()) with check (eh_admin());
