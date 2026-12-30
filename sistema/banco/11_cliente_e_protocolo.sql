-- Protocolo em sequência, aparência do link do cliente, troca de endereço e agenda ao vivo.
alter table negocios
  add column if not exists tema text not null default 'claro' check (tema in ('claro','escuro')),
  add column if not exists recado text check (length(recado) <= 120),
  add column if not exists slugs_antigos text[] not null default '{}';

-- protocolo 0001, 0002... em cada negócio
alter table agendamentos add column if not exists numero int;
with n as (select id, row_number() over (partition by negocio_id order by criado_em, id) r from agendamentos)
update agendamentos a set numero = n.r from n where n.id = a.id and a.numero is null;
create or replace function numera_agendamento() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext(new.negocio_id::text));
  new.numero := coalesce((select max(numero) from agendamentos where negocio_id = new.negocio_id), 0) + 1;
  return new;
end $$;
drop trigger if exists numera on agendamentos;
create trigger numera before insert on agendamentos for each row execute function numera_agendamento();

-- o dono pode trocar o endereço do link; o antigo continua abrindo e ninguém mais pode usá-lo
create or replace function protege_negocio() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not eh_admin()
     and (new.dono_id, new.ativo) is distinct from (old.dono_id, old.ativo)
  then raise exception 'Só o administrador pode mudar isso'; end if;
  new.slugs_antigos := old.slugs_antigos;
  if new.slug <> old.slug then
    if exists (select 1 from negocios where id <> new.id and new.slug = any(slugs_antigos))
    then raise exception 'Esse endereço já está em uso'; end if;
    new.slugs_antigos := array_remove(array_append(old.slugs_antigos, old.slug), new.slug);
  end if;
  return new;
end $$;
create or replace function endereco_livre() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from negocios where new.slug = any(slugs_antigos)) then raise exception 'Esse endereço já está em uso'; end if;
  new.slugs_antigos := '{}';
  return new;
end $$;
drop trigger if exists endereco on negocios;
create trigger endereco before insert on negocios for each row execute function endereco_livre();

create or replace function vitrine(p_slug text) returns json language sql stable security definer set search_path = public as $$
  select json_build_object('nome', n.nome, 'ramo', n.ramo, 'slug', n.slug, 'tema', n.tema, 'recado', n.recado,
    'servicos', (select coalesce(json_agg(json_build_object('id', s.id, 'nome', s.nome, 'tipo', s.tipo, 'preco', s.preco, 'minutos', s.minutos) order by s.preco), '[]')
                 from servicos s where s.negocio_id = n.id and s.ativo))
  from negocios n where (n.slug = p_slug or p_slug = any(n.slugs_antigos)) and n.ativo
  order by (n.slug = p_slug) desc limit 1 $$;

create or replace function acompanhar(p_codigo uuid) returns json language sql stable security definer set search_path = public as $$
  select json_build_object('negocio', n.nome, 'slug', n.slug, 'tema', n.tema, 'numero', a.numero, 'servico', s.nome, 'inicio', a.inicio, 'status', a.status, 'preco', a.preco,
    'previsao', a.comecou_em + (a.fim - a.inicio), 'motivo', a.motivo_cancelamento, 'cancelado_por', a.cancelado_por)
  from agendamentos a join negocios n on n.id = a.negocio_id join servicos s on s.id = a.servico_id
  where a.codigo = p_codigo $$;

-- a agenda do dono atualiza na hora
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'agendamentos')
  then alter publication supabase_realtime add table agendamentos; end if;
end $$;
