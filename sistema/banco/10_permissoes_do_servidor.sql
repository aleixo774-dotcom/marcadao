-- As funções do servidor (avisar, criar-dono) precisam ler estas tabelas.
-- Projetos novos do Supabase não dão essa permissão sozinhos.
grant select, update on agendamentos, negocios to service_role;
grant select on admins to service_role;
