# Infraestrutura — onde fica cada coisa

> Conferido em **02/12/2026**. Quem mudar qualquer item abaixo atualiza este arquivo no mesmo PR.
> Nada aqui tem segredo: chaves e senhas ficam só nos painéis (Vercel, Supabase, Resend), nunca no repositório.

## Resumo

| O quê | Onde | Situação em 02/12/2026 |
| --- | --- | --- |
| Código | GitHub `cristiancsc34/ecomerce`, branch `claude/azconfort-loja-real` | A `main` é legado — não usar |
| Site no ar | Vercel, conta `cristians-projects-006bedc2`, projeto `azconfort` | No ar, mas **parado em 19/11** (14 PRs atrás da base) |
| Domínio e DNS | Registro.br | Sem nenhum registro de e-mail |
| Banco, painel e fotos | Supabase, projeto `cuxoes` (conta do Cristian) | É o que a loja usa. Vai ser trocado pelo projeto novo |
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
- **`main`:** só tem a maquete antiga “RoyalMarket” (`ecomerce/index.html`, de 13/08/2025), anterior à loja. Fora de
  uso. Regra: nunca trabalhar nem fazer merge nela.
- **Atenção — branch padrão:** o GitHub ainda abre o repositório na `main`. Por isso uma sessão nova começa na maquete e
  não lê este arquivo nem o `CLAUDE.md`. Em 02/12/2026 duas sessões caíram nisso (`claude/exciting-bohr-fy0k4m` e
  `claude/blissful-allen-n35tv8`). Correção, decisão do Cristian: **Settings → General → Default branch →
  `claude/azconfort-loja-real`**.
- CI: [`.github/workflows/ci.yml`](../.github/workflows/ci.yml), em todo PR e no push de `main`, `az/**` e `claude/**`.

## Site (Vercel)

- Endereço: [https://www.azconfort.com.br](https://www.azconfort.com.br). O endereço sem `www` redireciona (308) para o
  `www`.
- Conta: `cristians-projects-006bedc2`. Projeto: **`azconfort`**, ligado a este repositório (conferido pela API da
  Vercel em 02/12/2026). O nome `cuxoes` que aparece em docs antigas é do projeto anterior.
- **Branch de produção: `claude/quirky-maxwell-xkyvq6`**, e não a base. O que está no ar é o código de 19/11/2026
  (commit `7b32b80`). Em 02/12/2026 esse mesmo commit foi republicado, com o “ok” do Cristian, só para aplicar o PIN
  novo do painel; o código não mudou. Os 14 PRs mesclados na base depois disso (#14, #15, #18 a #26, #35, #36 e #51) **não estão no ar**. Correção,
  decisão do Cristian: Vercel → `azconfort` → Settings → Git → **Production Branch → `claude/azconfort-loja-real`** e
  publicar o deploy mais recente da base. A prévia da base está pronta (build ok).
- Rotas agendadas (cron): em [`vercel.json`](../vercel.json) — `/api/avisos` e `/api/trama/sincronizar`.
- Deploy de produção: nunca feito pelo Claude (regra do `CLAUDE.md`).

### Variáveis cadastradas (02/12/2026, só os nomes)

| Variável | Produção | Prévia |
| --- | --- | --- |
| `NEXT_PUBLIC_SITE_URL`, `CATALOG_SOURCE`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | ✅ | ✅ |
| `ADMIN_PIN`, `ADMIN_PIN_EMAIL`, `ADMIN_PIN_PASSWORD`, `ANTHROPIC_API_KEY` | ✅ | ✅ |
| `OPENAI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (estúdio de fotos) | ✅ | — |
| `PAYMENT_PROVIDER` (`blu`), `BLU_AMBIENTE` (`homologacao`), `BLU_WEBHOOK_SECRET` (02/12, com o “ok”) | — | só na branch `claude/blissful-allen-n35tv8` |

- **Faltam** (lista completa em [`.env.example`](../.env.example)): e-mail (`RESEND_API_KEY`, `EMAIL_FROM`), 3D
  (`TRIPO_API_KEY`), proteção dos crons (`CRON_SECRET`, issue #5), pagamento online (`BLU_API_TOKEN`, que vem da Blu, e a chave de serviço do Supabase na prévia),
  integração Trama (`TRAMA_*`) e WhatsApp (`WHATSAPP_*`). `ALLOW_INDEXING` só no dia do lançamento (PR #37).
- **Prévia e produção usam o mesmo banco**: a URL e a chave pública do Supabase são uma entrada só para os dois
  ambientes. Um teste feito numa prévia grava no banco real.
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

- Projeto `cuxoes`, na **conta do Cristian**. O nome técnico fica como está (issue #3, ver `CLAUDE.md`).
- Painel da loja (`/admin`, com PIN) ligado a ele. Fotos no bucket `product-media`.
- Migrations em [`supabase/migrations`](../supabase/migrations). Aplicar migration exige o “ok” do Cristian.
- Variáveis: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.

### Projeto novo (criado em 02/12/2026, ainda não usado pela loja)

- **“azconfort's Project”** (ref `sefoubkgoorqkaexbian`), na organização **“azconfort's Org”**
  (`uhawvckmhmcoxqpymulv`), criada pelo Cristian. Região `us-east-2` (EUA), perto das funções da Vercel (`iad1`).
  Plano **free**.
- Estrutura pronta: 20 migrations aplicadas, as mesmas do tronco, incluindo `20261201000100_grants_service_role.sql` (PR #51, já na base,
  dá ao `service_role` acesso às tabelas). O cadastro aberto está desligado e o `site_url` aponta para
  `www.azconfort.com.br`.
- **Vazio:** sem produtos, usuários, pedidos nem fotos. O site e a Vercel continuam no `cuxoes`.
- **Sem backup:** em 02/12/2026 a API mostrava 0 backups e sem restauração por horário (PITR). Backup diário só existe no
  plano pago.
- **Decisão do Cristian (02/12/2026): ele vira o banco da loja, começando do zero.** Nada é copiado do `cuxoes`:
  pela chave pública, o `cuxoes` tinha 0 produtos publicados e só as 2 categorias que a migration já cria.
- O que falta para a troca:
  1. criar no banco novo o usuário admin e a conta usada pelo PIN do painel;
  2. a produção da Vercel passar a sair da base (clique do Cristian);
  3. trocar as 3 variáveis do Supabase **de produção** para o banco novo. A sugestão é deixar as prévias no `cuxoes`,
     como banco de teste;
  4. conferir site, painel e checkout.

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

1. Trocar a branch padrão do GitHub para `claude/azconfort-loja-real`.
2. Trocar a branch de produção da Vercel para `claude/azconfort-loja-real` e publicar (produção parada em 19/11).
3. Decidir se o repositório continua público.
4. Ligar o e-mail (Resend da AzConfort + registros no DNS).
5. Pagamento Blu: a branch `claude/blissful-allen-n35tv8` foi refeita em 02/12/2026 em cima da base e do PR #40, mas
   ainda não tem PR. As 3 variáveis da Blu valem só na prévia dessa branch; as outras prévias e a produção seguem no pagamento manual. Pagamento exige o
   “ok” do Cristian.
6. Acesso do Claude ao `cuxoes`: em 02/12/2026 o `SUPABASE_ACCESS_TOKEN` do ambiente das sessões estava inválido, e o
   token salvo para `api.supabase.com` só abre a organização nova (no `cuxoes` dá 403).
7. Decidir se as prévias ganham um banco de teste separado (hoje gravam no banco real).
8. Banco novo (`sefoubkgoorqkaexbian`): decidir se o plano sai do free (sem backup e pausado após 1 semana sem uso)
   para o Pro antes de receber pedidos.
