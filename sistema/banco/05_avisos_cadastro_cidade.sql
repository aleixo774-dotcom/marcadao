-- Aviso no celular, pedidos de "Quero usar" e página da cidade. Pode rodar mais de uma vez.

-- página da cidade: só aparece quem marcar
alter table negocios
  add column if not exists cidade text not null default 'Batatais',
  add column if not exists na_lista boolean not null default false;

create or replace function lista_negocios() returns json language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object('nome', nome, 'ramo', ramo, 'slug', slug, 'cidade', cidade) order by cidade, nome), '[]')
  from negocios where na_lista and ativo $$;

-- aviso no celular
alter table agendamentos
  add column if not exists avisou_novo boolean not null default false,
  add column if not exists avisou_cancel boolean not null default false;

create table if not exists inscricoes (
  endpoint text primary key check (length(endpoint) < 600),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  criado_em timestamptz not null default now()
);
-- chaves do aviso: só a função do servidor lê
create table if not exists config_servidor (chave text primary key, valor jsonb not null);
alter table inscricoes enable row level security;
alter table config_servidor enable row level security;
revoke all on inscricoes, config_servidor from anon, authenticated;
grant select, insert, update, delete on inscricoes to authenticated;
grant all on inscricoes, config_servidor to service_role;
drop policy if exists minhas on inscricoes;
create policy minhas on inscricoes for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- quero usar
create table if not exists interessados (
  id uuid primary key default gen_random_uuid(),
  negocio text not null check (length(negocio) between 2 and 60),
  ramo text not null check (length(ramo) < 30),
  contato text not null check (length(contato) between 2 and 60),
  fone text not null check (fone ~ '^\d{10,11}$'),
  email text check (length(email) < 120),
  cidade text check (length(cidade) < 60),
  situacao text not null default 'novo' check (situacao in ('novo','criado','descartado')),
  criado_em timestamptz not null default now()
);
alter table interessados enable row level security;
revoke all on interessados from anon, authenticated;
grant select, update on interessados to authenticated;
grant all on interessados to service_role;
drop policy if exists so_admin on interessados;
create policy so_admin on interessados for all to authenticated using (eh_admin()) with check (eh_admin());

create or replace function quero_usar(p_negocio text, p_ramo text, p_contato text, p_fone text, p_email text, p_cidade text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from interessados where fone = p_fone and criado_em > now() - interval '1 day') >= 3
     or (select count(*) from interessados where situacao = 'novo') >= 200
  then raise exception 'Já recebemos seu pedido. Vamos falar com você.'; end if;
  insert into interessados (negocio, ramo, contato, fone, email, cidade)
  values (trim(p_negocio), p_ramo, trim(p_contato), p_fone, nullif(trim(p_email), ''), nullif(trim(p_cidade), ''));
  return true;
end $$;

revoke execute on function lista_negocios(), quero_usar(text,text,text,text,text,text) from public;
grant execute on function lista_negocios(), quero_usar(text,text,text,text,text,text) to anon, authenticated;
