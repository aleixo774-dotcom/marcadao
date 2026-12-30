-- Categorias criadas pelo negócio ("+ Nova") passam a ficar guardadas, mesmo sem serviço usando.
alter table negocios add column if not exists categorias text[] not null default '{}';
-- guarda as que já existem hoje nos serviços
update negocios n set categorias = coalesce((
  select array_agg(distinct s.tipo) from servicos s
  where s.negocio_id = n.id and s.tipo not in ('padrao','moto','carro','suv','pequeno','medio','grande')), '{}')
where n.categorias = '{}';
