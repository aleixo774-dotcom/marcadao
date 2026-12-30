\pset tuples_only on
\pset format unaligned
insert into auth.users values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b');
insert into negocios (id, slug, nome, dono_id, vagas, dias_abertos) values
 ('10000000-0000-0000-0000-000000000001','lava-a','Lava A','00000000-0000-0000-0000-00000000000a',2,'{0,1,2,3,4,5,6}'),
 ('10000000-0000-0000-0000-000000000002','lava-b','Lava B','00000000-0000-0000-0000-00000000000b',1,'{0,1,2,3,4,5,6}');
insert into servicos (id, negocio_id, nome, preco, minutos) values
 ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','Completa',70,60),
 ('20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002','Simples',40,30);

create function public.espera_erro(q text, rotulo text) returns text language plpgsql as $$
begin execute q; return 'FALHOU: ' || rotulo; exception when others then return 'ok: ' || rotulo; end $$;
grant execute on function public.espera_erro(text,text) to anon, authenticated;

set role anon;
select case when count(*) > 0 then 'ok' else 'FALHOU' end || ': cliente vê horários livres' from horarios_livres('lava-a','20000000-0000-0000-0000-000000000001', current_date + 1);
create temp table h as select min(x) as ini from horarios_livres('lava-a','20000000-0000-0000-0000-000000000001', current_date + 1) x;
create temp table c as select agendar('lava-a','20000000-0000-0000-0000-000000000001', ini, 'Ana', '16999990001') as codigo from h;
select agendar('lava-a','20000000-0000-0000-0000-000000000001', ini, 'Bia', '16999990002') is not null from h \g /dev/null
select espera_erro(format($q$select agendar('lava-a','20000000-0000-0000-0000-000000000001', %L, 'Caio', '16999990003')$q$, ini), 'terceiro cliente não entra com 2 vagas ocupadas') from h;
select espera_erro('select * from agendamentos', 'cliente não lê a tabela');
select espera_erro($q$select agendar('lava-a','20000000-0000-0000-0000-000000000002', now() + interval '1 day', 'Xis', '16999990009')$q$, 'serviço de outro negócio é recusado');
select case when acompanhar(codigo)->>'status' = 'pedido' then 'ok' else 'FALHOU' end || ': cliente acompanha pelo código' from c;
reset role;
select case when array_agg(numero order by numero) = '{1,2}' then 'ok' else 'FALHOU' end || ': protocolo em sequência' from agendamentos;

set role authenticated; set teste.uid = '00000000-0000-0000-0000-00000000000b';
select case when count(*) = 0 then 'ok' else 'FALHOU' end || ': dono B não vê agenda do A' from agendamentos;
with u as (update agendamentos set status = 'cancelado' returning 1) select case when count(*) = 0 then 'ok' else 'FALHOU' end || ': dono B não altera agenda do A' from u;
select espera_erro($q$update negocios set ativo = false where slug = 'lava-b'$q$, 'dono não pausa a própria conta');
update negocios set slug = 'lava-bonita' where slug = 'lava-b';
select case when vitrine('lava-b')->>'slug' = 'lava-bonita' then 'ok' else 'FALHOU' end || ': link antigo continua abrindo depois da troca';
update negocios set slugs_antigos = '{lava-a}' where slug = 'lava-bonita';
select case when slugs_antigos = '{lava-b}' then 'ok' else 'FALHOU' end || ': dono não mexe na lista de endereços antigos' from negocios where slug = 'lava-bonita';
select espera_erro($q$insert into servicos (negocio_id, nome, preco, minutos) values ('10000000-0000-0000-0000-000000000001','Intruso',1,30)$q$, 'dono B não cria serviço no A');
set teste.uid = '00000000-0000-0000-0000-00000000000a';
select case when count(*) = 2 then 'ok' else 'FALHOU' end || ': dono A vê os 2 pedidos dele' from agendamentos;
update agendamentos set status = 'marcado';
reset role;

set role anon;
select case when cancelar(codigo) then 'ok' else 'FALHOU' end || ': cliente cancela pelo código' from c;
select case when count(*) > 0 then 'ok' else 'FALHOU' end || ': vaga volta a ficar livre' from h, horarios_livres('lava-a','20000000-0000-0000-0000-000000000001', current_date + 1) x where x = h.ini;

-- encaixe pelo dono
set role anon;
select espera_erro($q$select encaixar('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001', now() + interval '40 days', 'Intruso')$q$, 'cliente não usa o encaixe');
select espera_erro($q$select agendar('lava-a','20000000-0000-0000-0000-000000000001', (select min(x) from horarios_livres('lava-a','20000000-0000-0000-0000-000000000001', current_date + 3) x), 'Sem Fone', null)$q$, 'pedido pelo link continua exigindo telefone');
reset role;
set role authenticated; set teste.uid = '00000000-0000-0000-0000-00000000000b';
select espera_erro($q$select encaixar('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001', now() + interval '40 days', 'Intruso')$q$, 'dono B não encaixa no A');
set teste.uid = '00000000-0000-0000-0000-00000000000a';
select case when encaixar('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001', now() + interval '40 days', 'Balcão') is not null then 'ok' else 'FALHOU' end || ': dono encaixa sem telefone';
select encaixar('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001', now() + interval '40 days', 'Balcão 2') is not null \g /dev/null
select espera_erro($q$select encaixar('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001', now() + interval '40 days', 'Lotado')$q$, 'encaixe respeita as vagas');
reset role;

-- remarcar pelo cliente
set role anon;
create temp table r as select agendar('lava-bonita','20000000-0000-0000-0000-000000000002', (select min(x) from horarios_livres('lava-bonita','20000000-0000-0000-0000-000000000002', current_date + 5) x), 'Rita', '16999990010') as codigo;
create temp table o as select x as novo from r, horarios_para_remarcar((select codigo from r), current_date + 6) x limit 1;
select case when remarcar(codigo, (select novo from o)) then 'ok' else 'FALHOU' end || ': cliente remarca pelo código' from r;
select case when (acompanhar(codigo)->>'inicio')::timestamptz = (select novo from o) and acompanhar(codigo)->>'status' = 'pedido' then 'ok' else 'FALHOU' end || ': novo dia vale e volta a aguardar' from r;
select case when exists (select 1 from horarios_livres('lava-bonita','20000000-0000-0000-0000-000000000002', current_date + 5)) then 'ok' else 'FALHOU' end || ': horário antigo fica livre';
create temp table r2 as select agendar('lava-bonita','20000000-0000-0000-0000-000000000002', (select min(x) from horarios_livres('lava-bonita','20000000-0000-0000-0000-000000000002', current_date + 5) x), 'Sol', '16999990011') as codigo;
select espera_erro(format($q$select remarcar(%L, %L)$q$, codigo, (select novo from o)), 'não remarca em cima de outro cliente') from r2;
select cancelar(codigo) from r2 \g /dev/null
select case when not remarcar(codigo, (select novo from o)) then 'ok' else 'FALHOU' end || ': cancelado não é remarcado' from r2;
reset role;

-- origem pela página da cidade
set role anon;
create temp table v as select agendar('lava-bonita','20000000-0000-0000-0000-000000000002', (select min(x) from horarios_livres('lava-bonita','20000000-0000-0000-0000-000000000002', current_date + 9) x), 'Vera', '16999990020') as codigo;
select marcar_origem(codigo) from v \g /dev/null
create temp table v2 as select agendar('lava-bonita','20000000-0000-0000-0000-000000000002', (select min(x) from horarios_livres('lava-bonita','20000000-0000-0000-0000-000000000002', current_date + 9) x), 'Vera', '16999990020') as codigo;
select marcar_origem(codigo) from v2 \g /dev/null
reset role;
select case when (select origem from agendamentos where codigo = (select codigo from v)) = 'cidade_novo' and (select origem from agendamentos where codigo = (select codigo from v2)) = 'cidade' then 'ok' else 'FALHOU' end || ': separa cliente novo de quem já era cliente';
