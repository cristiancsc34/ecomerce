# Infraestrutura — onde fica cada coisa

> Conferido em **03/12/2026**. Quem mudar qualquer item abaixo atualiza este arquivo no mesmo PR.
> Nada aqui tem segredo: chaves e senhas ficam só nos painéis (Vercel, Supabase, Resend), nunca no repositório.

## Resumo

| O quê | Onde | Situação em 03/12/2026 |
| --- | --- | --- |
| Código | GitHub `cristiancsc34/ecomerce`, branch `claude/azconfort-loja-real` | É a branch padrão; a antiga `main` foi apagada |
| Site no ar | Vercel, conta `cristians-projects-006bedc2`, projeto `azconfort` | Publica a base desde 03/12/2026: **todo merge vai direto para o site** |
| Domínio e DNS | Registro.br | Sem nenhum registro de e-mail |
| Banco, painel e fotos | Supabase, projeto `sefoubkgoorqkaexbian` (org “azconfort's Org”, do Cristian) | Em produção desde 03/12/2026; o `cuxoes` ficou para as prévias |
| E-mail para o cliente | Resend (escolhido em [`NOTIFICACOES.md`](NOTIFICACOES.md)) | Domínio ainda não verificado |

## Conta Atlas: nada vai para lá

A conta **“atlas-solucoes-digitais”** não tem nada da AzConfort, e **nada da AzConfort vai para ela** — nem Vercel, nem
Supabase, nem Resend, nem qualquer outro serviço. Não criar, não alterar e não consultar nada lá, nem para diagnóstico:
o resultado não vale para a loja.

Os conectores das sessões do Claude podem estar logados nela (aconteceu em 02/12/2026). Se o conector mostrar o
time/organização `atlas-solucoes-digitais`, ele está na conta errada: parar e avisar o Cristian. Outros projetos dessa
conta não entram neste repositório, nem citados. Para ter conectores na conta certa, o Cristian conecta a conta dele em
[claude.ai/customize/connectors](https://claude.ai/customize/connectors) e abre uma sessão nova (os conectores são lidos
quando a sessão começa). Regra completa em [`CLAUDE.md`](../CLAUDE.md), item **Contas**.

## GitHub

- Repositório: [github.com/cristiancsc34/ecomerce](https://github.com/cristiancsc34/ecomerce) — **público**: qualquer
  pessoa pode ver o código.
- **Branch base:** `claude/azconfort-loja-real`. Cada issue vai numa branch `az/<nome>` com PR contra a base (fluxo no
  [`CLAUDE.md`](../CLAUDE.md)).
- **Branch padrão:** `claude/azconfort-loja-real`, desde 03/12/2026. Sessões novas já abrem na loja e leem o
  `CLAUDE.md`.
- **RoyalMarket apagada:** em 03/12/2026 o Cristian apagou a `main`, que só tinha a maquete antiga “RoyalMarket” (de
  13/08/2025), e 4 branches feitas em cima dela. Não existe mais `main` neste repositório.
- CI: [`.github/workflows/ci.yml`](../.github/workflows/ci.yml), em todo PR e no push de `main`, `az/**` e `claude/**`.

## Site (Vercel)

- Endereço: [https://www.azconfort.com.br](https://www.azconfort.com.br). O endereço sem `www` redireciona (308) para o
  `www`.
- Conta: `cristians-projects-006bedc2`. Projeto: **`azconfort`**, ligado a este repositório (conferido pela API da
  Vercel em 02/12/2026). O nome `cuxoes` que aparece em docs antigas é do projeto anterior.
- **Branch de produção: `claude/azconfort-loja-real`** (a base), desde 03/12/2026 às 00:34 UTC, a pedido do Cristian.
  Até então era `claude/quirky-maxwell-xkyvq6`, com o código parado em 19/11/2026 (commit `7b32b80`).
- Primeiro deploy de produção da base: `dpl_3jQ4zQUTbFJD9eYcBEsH5mmD37R5` (commit `7987352`). Conferido no mesmo dia:
  páginas da loja e do painel sem erro, login por PIN funcionando, catálogo vazio (banco começou do zero).
- **Todo merge na base publica direto em produção.** Por isso: PR só entra com o CI verde, com o teste de aceitação da
  issue e com o “ok” do Cristian (regra do `CLAUDE.md`: o Claude não faz deploy de produção por conta própria).
- Volta de emergência: promover o deploy `dpl_8anzJCXBTWzNeP5KNTf2dekg1xcH` (código de 19/11, ligado ao `cuxoes`).
- Rotas agendadas (cron): em [`vercel.json`](../vercel.json) — `/api/avisos` e `/api/trama/sincronizar`.

### Variáveis cadastradas (03/12/2026, só os nomes)

| Variável | Produção | Prévia |
| --- | --- | --- |
| `NEXT_PUBLIC_SITE_URL`, `CATALOG_SOURCE`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | ✅ | ✅ |
| `ADMIN_PIN`, `ADMIN_PIN_EMAIL`, `ADMIN_PIN_PASSWORD`, `ANTHROPIC_API_KEY` | ✅ | ✅ |
| `OPENAI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (estúdio de fotos) | ✅ | — |
| `PAYMENT_PROVIDER` (`blu`), `BLU_AMBIENTE` (`homologacao`), `BLU_WEBHOOK_SECRET` (02/12, com o “ok”) | — | só na branch `claude/blissful-allen-n35tv8` |

- **Faltam** (lista completa em [`.env.example`](../.env.example)): e-mail (`RESEND_API_KEY`, `EMAIL_FROM`), 3D
  (`TRIPO_API_KEY`), proteção dos crons (`CRON_SECRET`, issue #5), pagamento online (`BLU_API_TOKEN`, que vem da Blu, e a chave de serviço do Supabase na prévia),
  integração Trama (`TRAMA_*`) e WhatsApp (`WHATSAPP_*`). `ALLOW_INDEXING` só no dia do lançamento (PR #37).
- **Banco por ambiente:** as variáveis do Supabase e do PIN (`ADMIN_PIN_EMAIL`, `ADMIN_PIN_PASSWORD`) de **produção**
  apontam para o banco novo; as de **prévia**, para o `cuxoes`, que virou banco de teste.
- Não prender variável à branch base na prévia: a Vercel não deixa trocar a branch de produção enquanto existir uma
  (erro `branch_used_for_env_variable`). As duas que existiam foram apagadas em 03/12/2026.
- Mudar variável exige o “ok” do Cristian. Os valores ficam só no painel da Vercel.

## Domínio e DNS (Registro.br)

- Domínio `azconfort.com.br` registrado no Registro.br em 18/11/2026. **Vence em 18/11/2027.**
- DNS no próprio Registro.br: `a.sec.dns.br` e `b.sec.dns.br`.
- Registros existentes:

  | Nome | Tipo | Valor | Para quê |
  | --- | --- | --- | --- |
  | `azconfort.com.br` | A | `216.198.79.1` | Site na Vercel |
  | `www.azconfort.com.br` | CNAME | `0a6d4e33a7847263.vercel-dns-017.com` | Site na Vercel |

- **Não existe nenhum registro de e-mail** (MX, SPF, DKIM, DMARC): o domínio não recebe e-mail e ainda não está
  verificado para envio.
- Mudar DNS exige o “ok” do Cristian.

## Banco de dados (Supabase)

- Migrations em [`supabase/migrations`](../supabase/migrations). Aplicar migration exige o “ok” do Cristian.
- Variáveis: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.
- Fotos no bucket `product-media`. Os nomes técnicos ficam como estão (issue #3, ver `CLAUDE.md`).

### Banco da loja (produção desde 03/12/2026)

- **“azconfort's Project”** (ref `sefoubkgoorqkaexbian`), na organização **“azconfort's Org”**
  (`uhawvckmhmcoxqpymulv`), criada pelo Cristian. Região `us-east-2` (EUA), perto das funções da Vercel (`iad1`).
  Plano **free**.
- Estrutura: 21 migrations aplicadas (conferido em 03/12/2026). São as 20 do tronco, incluindo
  `20261201000100_grants_service_role.sql` (PR #51, que dá ao `service_role` acesso às tabelas), mais
  `20261202000200_pagamento_online.sql`, do PR #40, aplicada em 03/12/2026 com o “ok” do Cristian. **O banco fica uma
  migration à frente do tronco até o #40 entrar.** O cadastro aberto está desligado e o `site_url` aponta para
  `www.azconfort.com.br`.
- Começou vazio, por decisão do Cristian (02/12/2026): nada foi copiado do `cuxoes`, que tinha 0 produtos publicados.
  Tem a conta do PIN e o admin do painel (`/admin`).
- **Sem backup:** em 02/12/2026 a API mostrava 0 backups e sem restauração por horário (PITR). Backup diário só existe no
  plano pago.

### Banco de teste (prévias): `cuxoes`

- Projeto `cuxoes` (ref `pcrxojzztizrpjwxwvhz`), na conta do Cristian. Era o banco da loja até 03/12/2026.
- **Está atrás do tronco:** faltam pelo menos as migrations `20261119000300` e `20261120000100` (conferido em 03/12 pela
  chave pública: não existem a tabela `shipping_carrier_quotes` nem os campos de SEO das categorias). Telas que usam isso podem dar erro nas prévias até as migrations
  serem aplicadas nele.

## E-mail (Resend)

- Provedor recomendado em [`NOTIFICACOES.md`](NOTIFICACOES.md): Resend. Variáveis no `.env.example`: `EMAIL_PROVIDER`,
  `EMAIL_API_KEY`, `RESEND_API_KEY` e `EMAIL_FROM`.
- Em 02/12/2026 o domínio não tem os registros que o Resend exige (SPF/DKIM). Ou seja, o envio com remetente
  `@azconfort.com.br` ainda não está pronto.
- Para ligar, com o “ok” do Cristian: usar um Resend **da AzConfort** (não o da Atlas), adicionar o domínio lá, colocar
  no Registro.br os registros que o Resend mostrar e criar o DMARC.

## Como conferir de novo (sem precisar de acesso às contas)

```bash
curl -sI https://www.azconfort.com.br | grep -iE "^(HTTP|server|x-vercel)"
```

```bash
curl -s "https://dns.google/resolve?name=www.azconfort.com.br&type=CNAME"
```

```bash
curl -s "https://dns.google/resolve?name=azconfort.com.br&type=MX"
```

```bash
curl -s "https://dns.google/resolve?name=resend._domainkey.azconfort.com.br&type=TXT"
```

```bash
curl -s https://rdap.registro.br/domain/azconfort.com.br
```

## Pendências (decisão do Cristian)

Tirar cada item daqui quando resolver.

1. Decidir se o repositório continua público.
2. Ligar o e-mail (Resend da AzConfort + registros no DNS).
3. Pagamento online (com o “ok” do Cristian):
   - O PR #40 traz o pagamento plugável. A migration dele (`20261202000200`) já está no banco da loja.
   - A Blu está no PR #54, em rascunho. Ele sai da branch `claude/blissful-allen-n35tv8`, aponta para o #40 e fecha a #53.
   - A migration do #54 (`20261202000300_pagamento_em_dobro`) **não foi aplicada em nenhum banco**. Ela entra na
     produção depois do merge do #54 e antes de ligar a Blu.
   - As 3 variáveis da Blu valem só na prévia da branch do #54. As outras prévias e a produção seguem no pagamento manual.
4. Acesso do Claude ao `cuxoes`: em 02/12/2026 o `SUPABASE_ACCESS_TOKEN` do ambiente das sessões estava inválido, e o
   token salvo para `api.supabase.com` só abre a organização nova (no `cuxoes` dá 403).
5. Banco da loja (`sefoubkgoorqkaexbian`): decidir se o plano sai do free (sem backup e pausado após 1 semana sem uso)
   para o Pro antes de receber pedidos.
6. Banco de teste (`cuxoes`): aplicar as migrations que faltam (ou criar outro banco de teste) para as prévias
   funcionarem por inteiro.
