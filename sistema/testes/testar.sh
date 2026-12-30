#!/bin/sh
# Testa o banco num Postgres local descartável, imitando o login do Supabase.
set -e
cd "$(dirname "$0")"
BIN=$(ls -d /usr/lib/postgresql/*/bin | tail -1); D=$(mktemp -d); chown postgres "$D"; cp ../banco/*.sql ./*.sql "$D"; chmod 755 "$D"/*
su postgres -c "$BIN/initdb -D $D/db -A trust >/dev/null && $BIN/pg_ctl -D $D/db -o \"-k $D -h ''\" -l $D/log start >/dev/null"
trap 'su postgres -c "$BIN/pg_ctl -D $D/db stop >/dev/null"; rm -rf "$D"' EXIT
su postgres -c "cd $D && psql -h $D -q -v ON_ERROR_STOP=1 -f imita_supabase.sql -f 01_estrutura.sql -f 02_seguranca.sql -f 03_cliente.sql -f 04_cancelamento.sql -f 05_avisos_cadastro_cidade.sql -f 06_ramos.sql -f 07_duracao_em_dias.sql -f 08_mensalidades.sql -f 09_categorias.sql -f 10_permissoes_do_servidor.sql -f 11_cliente_e_protocolo.sql -f 12_loja_para_o_cliente.sql -f 13_encaixe.sql -f 14_marca_da_loja.sql -f 15_remarcar.sql -f 16_excluir_servico.sql -f 17_cidade_ligada.sql -f 18_origem_cidade.sql -f casos.sql"
