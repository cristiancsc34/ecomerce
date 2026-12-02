# Infraestrutura — onde fica cada coisa

> Conferido em **02/12/2026**. Quem mudar qualquer item abaixo atualiza este arquivo no mesmo PR.
> Nada aqui tem segredo: chaves e senhas ficam só nos painéis (Vercel, Supabase, Resend), nunca no repositório.

## Resumo

| O quê | Onde | Situação em 02/12/2026 |
| --- | --- | --- |
| Código | GitHub `cristiancsc34/ecomerce`, branch `claude/azconfort-loja-real` | A `main` é legado — não usar |
| Site no ar | Vercel, conta `cristians-projects-006bedc2` | [www.azconfort.com.br](https://www.azconfort.com.br) no ar |
| Domínio e DNS | Registro.br | Sem nenhum registro de e-mail |
| Banco, painel e fotos | Supabase, projeto `cuxoes` (conta do Cristian) | Painel em `/admin` |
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
- Conta: `cristians-projects-006bedc2`.
- Projeto: `azconfort` — onde ficam os domínios e as prévias dos PRs, segundo a revisão do time AZ no PR #36. O
  `CLAUDE.md` ainda cita o projeto `cuxoes`: **confirmar no painel da Vercel** e corrigir o nome que estiver errado
  (aqui e no `CLAUDE.md`).
- Rotas agendadas (cron): em [`vercel.json`](../vercel.json) — `/api/avisos` e `/api/trama/sincronizar`.
- Variáveis de ambiente: os nomes estão em [`.env.example`](../.env.example); os valores, só no painel da Vercel.
  Mudar variável exige o “ok” do Cristian.
- Deploy de produção: nunca feito pelo Claude (regra do `CLAUDE.md`).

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
2. Confirmar o nome do projeto na Vercel (`azconfort` ou `cuxoes`) e corrigir aqui e no `CLAUDE.md`.
3. Decidir se o repositório continua público.
4. Ligar o e-mail (Resend da AzConfort + registros no DNS).
5. Branch `claude/blissful-allen-n35tv8`: backend de pagamento Blu feito em 02/12/2026 em cima da maquete antiga, fora da
   estrutura da loja e sem PR. Pagamento exige o “ok” do Cristian; ver a issue #45 antes de aproveitar algo dela.
