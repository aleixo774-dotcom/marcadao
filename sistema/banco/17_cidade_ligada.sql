-- Loja nova já aparece na página da cidade; o dono pode desligar em Minha loja. Não muda as que já existem.
alter table negocios alter column na_lista set default true;
