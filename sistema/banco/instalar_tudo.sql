-- Marcadão · estrutura do banco (Supabase/Postgres). Rodar uma vez no SQL Editor.
create table admins (user_id uuid primary key references auth.users(id) on delete cascade);

create table negocios (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null check (slug ~ '^[a-z0-9-]{3,40}$'),
  nome text not null,
  ramo text not null default 'lava',
  dono_id uuid references auth.users(id),
  fuso text not null default 'America/Sao_Paulo',
  abre time not null default '08:00',
  fecha time not null default '18:00',
  vagas int not null default 1 check (vagas between 1 and 50),
  dias_abertos int[] not null default '{1,2,3,4,5,6}',   -- 0 = domingo
  confirma_sozinho boolean not null default false,
  ativo boolean not null default true
);

create table servicos (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references negocios(id) on delete cascade,
  nome text not null,
  tipo text not null default 'padrao',       -- moto, carro, suv, porte etc.
  preco numeric(10,2) not null check (preco >= 0),
  minutos int not null check (minutos between 5 and 600),
  ativo boolean not null default true,
  unique (negocio_id, id)
);

create table datas_fechadas (
  negocio_id uuid not null references negocios(id) on delete cascade,
  dia date not null,
  primary key (negocio_id, dia)
);

create table agendamentos (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references negocios(id) on delete cascade,
  servico_id uuid not null,
  codigo uuid not null unique default gen_random_uuid(),  -- link do cliente
  cliente_nome text not null check (length(cliente_nome) between 2 and 80),
  cliente_fone text not null check (cliente_fone ~ '^[0-9]{10,11}$'),
  inicio timestamptz not null,
  fim timestamptz not null,
  preco numeric(10,2) not null,
  status text not null default 'pedido'
    check (status in ('pedido','marcado','andamento','pronto','entregue','cancelado')),
  comecou_em timestamptz,
  pago_com text check (pago_com in ('pix','cartao','dinheiro')),
  criado_em timestamptz not null default now(),
  foreign key (negocio_id, servico_id) references servicos (negocio_id, id)
);
create index on agendamentos (negocio_id, inicio);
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
-- O que o cliente pode fazer sem senha.
create function vitrine(p_slug text) returns json language sql stable security definer set search_path = public as $$
  select json_build_object('nome', n.nome, 'ramo', n.ramo,
    'servicos', (select coalesce(json_agg(json_build_object('id', s.id, 'nome', s.nome, 'tipo', s.tipo, 'preco', s.preco, 'minutos', s.minutos) order by s.preco), '[]')
                 from servicos s where s.negocio_id = n.id and s.ativo))
  from negocios n where n.slug = p_slug and n.ativo $$;

create function horarios_livres(p_slug text, p_servico uuid, p_dia date)
returns setof timestamptz language sql stable security definer set search_path = public as $$
  select t.ini
  from negocios n
  join servicos s on s.negocio_id = n.id and s.id = p_servico and s.ativo
  cross join lateral (
    select (g at time zone n.fuso) as ini, make_interval(mins => s.minutos) as dur
    from generate_series(p_dia + n.abre, p_dia + n.fecha - make_interval(mins => s.minutos), interval '30 minutes') g
  ) t
  where n.slug = p_slug and n.ativo
    and extract(dow from p_dia)::int = any(n.dias_abertos)
    and p_dia <= current_date + 60
    and not exists (select 1 from datas_fechadas f where f.negocio_id = n.id and f.dia = p_dia)
    and t.ini > now()
    -- em nenhum momento do atendimento as vagas podem estar todas ocupadas
    and not exists (
      select 1 from generate_series(t.ini, t.ini + t.dur - interval '1 minute', interval '5 minutes') m
      where (select count(*) from agendamentos a where a.negocio_id = n.id
             and a.status not in ('cancelado','entregue') and a.inicio <= m and a.fim > m) >= n.vagas)
  order by 1 $$;

create function agendar(p_slug text, p_servico uuid, p_inicio timestamptz, p_nome text, p_fone text)
returns uuid language plpgsql security definer set search_path = public as $$
declare n negocios; s servicos; c uuid;
begin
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

create function acompanhar(p_codigo uuid) returns json language sql stable security definer set search_path = public as $$
  select json_build_object('negocio', n.nome, 'servico', s.nome, 'inicio', a.inicio, 'status', a.status, 'preco', a.preco,
    'previsao', a.comecou_em + (a.fim - a.inicio))
  from agendamentos a join negocios n on n.id = a.negocio_id join servicos s on s.id = a.servico_id
  where a.codigo = p_codigo $$;

create function cancelar(p_codigo uuid) returns boolean language plpgsql security definer set search_path = public as $$
begin
  update agendamentos set status = 'cancelado' where codigo = p_codigo and status in ('pedido','marcado');
  return found;
end $$;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function eh_admin(), meu_negocio(uuid) to authenticated;
grant execute on function vitrine(text), horarios_livres(text,uuid,date), agendar(text,uuid,timestamptz,text,text), acompanhar(uuid), cancelar(uuid) to anon, authenticated;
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
-- Categorias criadas pelo negócio ("+ Nova") passam a ficar guardadas, mesmo sem serviço usando.
alter table negocios add column if not exists categorias text[] not null default '{}';
-- guarda as que já existem hoje nos serviços
update negocios n set categorias = coalesce((
  select array_agg(distinct s.tipo) from servicos s
  where s.negocio_id = n.id and s.tipo not in ('padrao','moto','carro','suv','pequeno','medio','grande')), '{}')
where n.categorias = '{}';
-- As funções do servidor (avisar, criar-dono) precisam ler estas tabelas.
-- Projetos novos do Supabase não dão essa permissão sozinhos.
grant select, update on agendamentos, negocios to service_role;
grant select on admins to service_role;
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
-- O que o cliente precisa para se localizar: funcionamento, endereço e WhatsApp da loja.
alter table negocios
  add column if not exists endereco text check (length(endereco) <= 120),
  add column if not exists fone text check (fone ~ '^[0-9]{10,11}$');

create or replace function vitrine(p_slug text) returns json language sql stable security definer set search_path = public as $$
  select json_build_object('nome', n.nome, 'ramo', n.ramo, 'slug', n.slug, 'tema', n.tema, 'recado', n.recado,
    'abre', n.abre, 'fecha', n.fecha, 'dias_abertos', n.dias_abertos, 'endereco', n.endereco, 'fone', n.fone,
    'fechadas', (select coalesce(json_agg(f.dia), '[]') from datas_fechadas f where f.negocio_id = n.id and f.dia >= current_date - 1),
    'servicos', (select coalesce(json_agg(json_build_object('id', s.id, 'nome', s.nome, 'tipo', s.tipo, 'preco', s.preco, 'minutos', s.minutos) order by s.preco), '[]')
                 from servicos s where s.negocio_id = n.id and s.ativo))
  from negocios n where (n.slug = p_slug or p_slug = any(n.slugs_antigos)) and n.ativo
  order by (n.slug = p_slug) desc limit 1 $$;

create or replace function acompanhar(p_codigo uuid) returns json language sql stable security definer set search_path = public as $$
  select json_build_object('negocio', n.nome, 'slug', n.slug, 'tema', n.tema, 'numero', a.numero, 'servico', s.nome, 'inicio', a.inicio, 'fim', a.fim, 'status', a.status, 'preco', a.preco,
    'endereco', n.endereco, 'fone', n.fone,
    'previsao', a.comecou_em + (a.fim - a.inicio), 'motivo', a.motivo_cancelamento, 'cancelado_por', a.cancelado_por)
  from agendamentos a join negocios n on n.id = a.negocio_id join servicos s on s.id = a.servico_id
  where a.codigo = p_codigo $$;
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
-- Logo e cor de cada loja nas telas do cliente.
alter table negocios
  add column if not exists cor text check (cor ~ '^#[0-9a-f]{6}$'),
  add column if not exists logo text check (length(logo) <= 200000 and logo ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$');

create or replace function vitrine(p_slug text) returns json language sql stable security definer set search_path = public as $$
  select json_build_object('nome', n.nome, 'ramo', n.ramo, 'slug', n.slug, 'tema', n.tema, 'recado', n.recado, 'cor', n.cor, 'logo', n.logo,
    'abre', n.abre, 'fecha', n.fecha, 'dias_abertos', n.dias_abertos, 'endereco', n.endereco, 'fone', n.fone,
    'fechadas', (select coalesce(json_agg(f.dia), '[]') from datas_fechadas f where f.negocio_id = n.id and f.dia >= current_date - 1),
    'servicos', (select coalesce(json_agg(json_build_object('id', s.id, 'nome', s.nome, 'tipo', s.tipo, 'preco', s.preco, 'minutos', s.minutos) order by s.preco), '[]')
                 from servicos s where s.negocio_id = n.id and s.ativo))
  from negocios n where (n.slug = p_slug or p_slug = any(n.slugs_antigos)) and n.ativo
  order by (n.slug = p_slug) desc limit 1 $$;

create or replace function acompanhar(p_codigo uuid) returns json language sql stable security definer set search_path = public as $$
  select json_build_object('negocio', n.nome, 'slug', n.slug, 'tema', n.tema, 'cor', n.cor, 'logo', n.logo, 'numero', a.numero, 'servico', s.nome, 'inicio', a.inicio, 'fim', a.fim, 'status', a.status, 'preco', a.preco,
    'endereco', n.endereco, 'fone', n.fone,
    'previsao', a.comecou_em + (a.fim - a.inicio), 'motivo', a.motivo_cancelamento, 'cancelado_por', a.cancelado_por)
  from agendamentos a join negocios n on n.id = a.negocio_id join servicos s on s.id = a.servico_id
  where a.codigo = p_codigo $$;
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
-- "Excluir" um serviço só o esconde: os agendamentos já feitos continuam com nome e valor.
alter table servicos add column if not exists excluido boolean not null default false;
-- Loja nova já aparece na página da cidade; o dono pode desligar em Minha loja. Não muda as que já existem.
alter table negocios alter column na_lista set default true;
-- De onde veio o agendamento: 'cidade_novo' = pela página da cidade, primeira vez na loja; 'cidade' = já era cliente.
alter table agendamentos add column if not exists origem text check (origem in ('cidade','cidade_novo'));

create or replace function marcar_origem(p_codigo uuid) returns void language sql security definer set search_path = public as $$
  update agendamentos a set origem = case when exists (select 1 from agendamentos o where o.negocio_id = a.negocio_id and o.id <> a.id and o.cliente_fone = a.cliente_fone)
    then 'cidade' else 'cidade_novo' end
  where a.codigo = p_codigo and a.origem is null and a.criado_em > now() - interval '5 minutes' $$;
revoke execute on function marcar_origem(uuid) from public;
grant execute on function marcar_origem(uuid) to anon, authenticated;
