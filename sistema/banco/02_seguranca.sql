-- Quem vê o quê. O cliente (anon) não lê tabela nenhuma: só usa as funções do arquivo 03.
create function eh_admin() returns boolean language sql stable security definer set search_path = public
  as $$ select exists (select 1 from admins where user_id = auth.uid()) $$;
create function meu_negocio(n uuid) returns boolean language sql stable security definer set search_path = public
  as $$ select eh_admin() or exists (select 1 from negocios where id = n and dono_id = auth.uid() and ativo) $$;

alter table admins enable row level security;
alter table negocios enable row level security;
alter table servicos enable row level security;
alter table datas_fechadas enable row level security;
alter table agendamentos enable row level security;
revoke all on admins, negocios, servicos, datas_fechadas, agendamentos from anon, authenticated;

grant select, insert, update on negocios to authenticated;
grant select, insert, update on servicos to authenticated;
grant select, insert, delete on datas_fechadas to authenticated;
grant select, update on agendamentos to authenticated;

create policy ver on negocios for select to authenticated using (meu_negocio(id));
create policy criar on negocios for insert to authenticated with check (eh_admin());
create policy mudar on negocios for update to authenticated using (meu_negocio(id)) with check (meu_negocio(id));
create policy tudo on servicos for all to authenticated using (meu_negocio(negocio_id)) with check (meu_negocio(negocio_id));
create policy tudo on datas_fechadas for all to authenticated using (meu_negocio(negocio_id)) with check (meu_negocio(negocio_id));
create policy ver on agendamentos for select to authenticated using (meu_negocio(negocio_id));
create policy mudar on agendamentos for update to authenticated using (meu_negocio(negocio_id)) with check (meu_negocio(negocio_id));

-- dono não troca o próprio dono, o endereço do link nem reativa conta pausada
create function protege_negocio() returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null and not eh_admin()
     and (new.dono_id, new.slug, new.ativo) is distinct from (old.dono_id, old.slug, old.ativo)
  then raise exception 'Só o administrador pode mudar isso'; end if;
  return new;
end $$;
create trigger protege before update on negocios for each row execute function protege_negocio();
