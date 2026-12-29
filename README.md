# marquey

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

O acesso do dono é criado pela própria tela (aba **Novo** ou **Minha loja**). Isso usa a função `supabase/functions/criar-dono`, publicada em *Supabase > Edge Functions* com o nome `criar-dono` (manter *Verify JWT* ligado). Se o código dela mudar, publicar de novo lá: a Cloudflare não publica essa parte.

Outros endereços: `/?cidade` (negócios que marcaram "Aparecer na página da cidade") e `/?quero` (pedido de quem quer usar; aparece para o administrador na aba **Novo**).

Aviso no celular do dono: função `supabase/functions/avisar`, publicada com o nome `avisar`. Ela cria as próprias chaves na tabela `config_servidor`. No iPhone só funciona com o app adicionado à tela de início.

Testes: `sistema/testes/testar.sh` (banco) e `sistema/testes/testar-app.sh` (ponta a ponta, precisa do PostgREST).

Ainda só no protótipo: equipe e comissão, extras, cupons, fidelidade, assinatura, resultados e chamar de volta.

A marca ainda não foi pesquisada no INPI. Nunca guardar aqui a chave `secret`/`service_role` nem a senha do banco.

O repositório e o endereço na Cloudflare continuam `marcadao` para não quebrar links já instalados.
