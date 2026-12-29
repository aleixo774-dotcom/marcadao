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
