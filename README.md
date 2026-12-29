# Marcadão

Agendamento online para lava-rápido e outros serviços. *Marcou, tá marcadão.*

## O que há aqui

| Pasta | Conteúdo |
|---|---|
| `index.html` | Protótipo clicável (dados só no aparelho; WhatsApp, Pix e assinatura são simulados) |
| `app/` | O sistema de verdade, ligado ao Supabase |
| `sistema/banco/` | Banco de dados para o Supabase: rodar `01`, `02` e `03`, nessa ordem, no SQL Editor |
| `sistema/testes/` | `testar.sh` testa o banco num Postgres local |
| `marca/` | Logo, símbolo, ícones e favicons |

## O app de verdade (`app/`)

Site estático ligado ao Supabase, no ar em https://marcadao.aleixo774.workers.dev (Cloudflare). **Cada envio para a `main` publica sozinho.** Mudança no banco é um arquivo novo em `sistema/banco/`, rodado à mão no SQL Editor do Supabase.

| Endereço | O que abre |
|---|---|
| `/` | Login e painel de quem atende |
| `/?n=nome-do-negocio` | Agendamento do cliente |
| `/?c=codigo` | Acompanhamento do horário |

Para ligar um dono a um negócio, crie o usuário em *Authentication > Users* e rode no SQL Editor:

```sql
update negocios set dono_id = (select id from auth.users where email = 'EMAIL-DO-DONO') where slug = 'nome-do-negocio';
```

Testes: `sistema/testes/testar.sh` (banco) e `sistema/testes/testar-app.sh` (ponta a ponta, precisa do PostgREST).

Ainda só no protótipo: equipe e comissão, extras, cupons, fidelidade, assinatura, resultados e chamar de volta. O aviso de pedido novo só aparece com o painel aberto.

A marca ainda não foi pesquisada no INPI. Nunca guardar aqui a chave `secret`/`service_role` nem a senha do banco.
