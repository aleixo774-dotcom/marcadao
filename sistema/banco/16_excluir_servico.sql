-- "Excluir" um serviço só o esconde: os agendamentos já feitos continuam com nome e valor.
alter table servicos add column if not exists excluido boolean not null default false;
