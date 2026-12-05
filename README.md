# AzConfort — loja de móveis (azconfort.com.br)

Loja online responsiva de móveis (sofás, mesas, poltronas e cadeiras), com painel administrativo seguro, frete por CEP,
estúdio de fotos e 3D com IA e visualização 3D. O pagamento online ainda espera a API do banco Blue
([`docs/PAGAMENTO.md`](docs/PAGAMENTO.md)).

<!-- kit:remover -->
A especificação original está em [`SPEC-MVP-CUXOES.md`](SPEC-MVP-CUXOES.md) (a loja nasceu como “Cuxões”; desde
19/11/2026 a marca é **AzConfort**, em [`config/brand.ts`](config/brand.ts)).
<!-- /kit:remover -->

## Estado atual

| Área | Situação |
| --- | --- |
| Vitrine estilo marketplace (abre direto na grade de produtos, busca, produto com barra de compra e 3D, categorias, sacola, atendimento, políticas) | ✅ Pronta |
| Painel administrativo (login, produtos, variações, mídia, status, pré-visualização, categorias, auditoria) | ✅ Pronto (exige Supabase) |
| Banco (Postgres/Supabase) com RLS, Storage, regras de publicação e auditoria | ✅ Migração versionada e testada |
| Modo demonstração (sem banco) com os 2 produtos reais exportados do estúdio, sem preço | ✅ Identificado em toda a loja (“Versão de demonstração” no rodapé), `noindex` |
| Visualizador 3D sob demanda (GLB) e realidade aumentada (“Ver no seu ambiente”, câmera do celular) | ✅ Pronto e testado com a Poltrona Azul ([`docs/IA-E-3D.md`](docs/IA-E-3D.md)) |
| Assistente de vendas (chat “Ajuda”) | ✅ Claude Haiku, só com dados do catálogo, com trava contra preço/medida/prazo inventados — liga com `ANTHROPIC_API_KEY` ([`docs/ASSISTENTE.md`](docs/ASSISTENTE.md)) |
| Pedido pelo site (`/finalizar`) | ✅ Entrega, frete e forma de pagamento; o pedido entra como “recebido” e a loja confirma o pagamento no painel. Só com o catálogo do Supabase (em demonstração, o cliente fala com o atendimento) — [`docs/FLUXO-DE-COMPRA.md`](docs/FLUXO-DE-COMPRA.md) |
| Avisos de pedido (WhatsApp e e-mail) | ✅ A cada etapa do pedido, por e-mail (Resend) e WhatsApp (API oficial da Meta), com fila idempotente e novas tentativas. Só enviam com as chaves configuradas no servidor e o canal ligado pelo dono no painel (Entrega e avisos) — [`docs/FRETE-E-AVISOS.md`](docs/FRETE-E-AVISOS.md); opções de provedor em [`docs/NOTIFICACOES.md`](docs/NOTIFICACOES.md) |
| Pedidos e entregas (pós-compra) | ✅ Painel **Pedidos**: venda fechada no atendimento vira pedido, com etapas (pago, preparação, enviado/agendado, saiu para entrega, entregue, troca), aviso ao cliente no WhatsApp com um toque e página **Acompanhar pedido** para o cliente — [`docs/LOGISTICA.md`](docs/LOGISTICA.md) |
| Fábrica e logística (Trama) | ✅ Pedido confirmado vai sozinho para o Trama, que reserva do estoque (expedição) ou abre a ordem de produção (fábrica); cada etapa (produção, entrega agendada, saiu, entregue, cancelado) volta por webhook para a página do cliente. Liga com `TRAMA_API_URL` e `TRAMA_API_KEY` — [`docs/INTEGRACAO-TRAMA.md`](docs/INTEGRACAO-TRAMA.md) |
| Frete por CEP na sacola e no checkout | ✅ Formas de entrega cadastradas no painel (Entrega e avisos); o valor entra no pedido, conferido no banco. CEP sem forma cadastrada = “a combinar” |
| Pagamento (Pix, cartão, boleto) | 🧱 O cliente escolhe a forma e ela fica no pedido; a cobrança online espera a API do banco Blue ([`docs/PAGAMENTO.md`](docs/PAGAMENTO.md)) |
| Estúdio de fotos e 3D no painel | ✅ Tudo na nuvem (Vercel), sem computador ligado — [`docs/ESTUDIO-IA.md`](docs/ESTUDIO-IA.md). Fotos do celular com limpeza de fundo pelo ChatGPT (~20 s), 4 fotos de catálogo recriadas por IA (~45 s, com conferência humana), nome e descrição lidos das fotos uma vez e guardados (“Aprimorar descrição”), 3D pela API do Tripo. |

**Produtos de demonstração.** No modo demonstração, a vitrine mostra só os dois produtos reais cadastrados pelo
estúdio, Poltrona Azul Estrutura Clara e Cadeira Cinza Trama ([`lib/catalog/demo-data.ts`](lib/catalog/demo-data.ts)),
sem preço, medidas nem materiais (ainda não confirmados); continuam marcados como demonstração e não podem ser pedidos.
Com o banco ligado, os dois também aparecem na loja de verdade como vitrine (selo “Demonstração”, sem preço, sem
sacola, fora do Google) enquanto nenhum produto real estiver publicado: o primeiro produto real publicado tira os dois
sozinho ([`lib/catalog/showcase.ts`](lib/catalog/showcase.ts)).
Os produtos “Nuvem Essencial”, “Brisa Premium” e “Sereno Híbrido” existem só em [`supabase/seed.sql`](supabase/seed.sql):
são placeholders da primeira versão (preço, firmeza e altura ilustrativos; materiais/garantia/cuidados vazios de
propósito), ficam em rascunho e o banco impede que sejam publicados.

## Stack

- **Next.js 16** (App Router, Cache Components, Partial Prerendering) + **TypeScript**
- **Tailwind CSS 4** com tokens da marca em [`app/globals.css`](app/globals.css) e [`config/tokens.ts`](config/tokens.ts)
- **Supabase** (Postgres + Auth + Storage), acessado só com a chave pública + RLS
- **Zod** + **React Hook Form** (o mesmo esquema valida no navegador e no servidor)
- **Vitest** (regras, RLS em Postgres embutido) e **Playwright** (E2E + acessibilidade com axe)
- Deploy pensado para **Vercel**

## Começando (modo demonstração, sem banco)

Requisitos: Node 22+ e npm.

```bash
npm ci
npm run dev
```

Abra <http://localhost:3000>. Sem Supabase configurado, a loja roda em **modo demonstração**: “Versão de
demonstração” no rodapé, os dois produtos de demonstração (sem preço, não podem ser pedidos) e nada indexável. O painel
(`/admin`) mostra como conectar o banco.

## Variáveis de ambiente

Copie [`.env.example`](.env.example) para `.env.local`.

| Variável | Pública? | Para quê |
| --- | --- | --- |
| `NEXT_PUBLIC_SITE_URL` | sim | URL canônica (SEO, sitemap, Open Graph). Obrigatória em produção: sem ela o build falha (só a prévia da Vercel usa o próprio endereço) |
| `NEXT_PUBLIC_BRAND_NAME` | sim | Nome da marca (padrão: AzConfort) |
| `CATALOG_SOURCE` | não | `demo` ou `supabase`. Vazio: Supabase se configurado, senão demonstração (em produção, com aviso no log; na produção da Vercel, o build falha) |
| `NEXT_PUBLIC_SUPABASE_URL` | sim | URL do projeto Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | sim | Chave pública (anon/publishable). Segura por causa do RLS |
| `SUPABASE_SERVICE_ROLE_KEY` | **não** | `npm run admin:create` na sua máquina e a **IA na nuvem** (estúdio de fotos e 3D). Na Vercel, só como variável **Sensitive** do servidor; nunca com prefixo `NEXT_PUBLIC_` |
| `FAL_KEY` | **não** | Opcional: limpeza de fundo pela fal.ai. Sem ela, quem limpa é o ChatGPT (veja [`docs/ESTUDIO-IA.md`](docs/ESTUDIO-IA.md)) |
| `OPENAI_API_KEY`, `TRIPO_API_KEY` | **não** | Limpeza do fundo, fotos de catálogo e textos (OpenAI) e modelo 3D (Tripo) do estúdio |
| `AI_CLOUD` | não | `0` desliga a IA na nuvem (para usar só o processador local). Vazio: ligada quando as chaves existem |
| `ADMIN_PIN`, `ADMIN_PIN_EMAIL`, `ADMIN_PIN_PASSWORD` | **não** | Entrada no painel por PIN (veja [`docs/PAINEL.md`](docs/PAINEL.md)). Vazio = só e-mail e senha |
| `TRAMA_API_URL`, `TRAMA_API_KEY`, `TRAMA_WEBHOOK_SEGREDO` | **não** | Fábrica e logística: envia os pedidos confirmados ao Trama e recebe as etapas ([`docs/INTEGRACAO-TRAMA.md`](docs/INTEGRACAO-TRAMA.md)) |
| `ANTHROPIC_API_KEY`, `ASSISTANT_MODEL`, `ASSISTANT_ENABLED` | **não** | Assistente de vendas (botão “Ajuda”): a chave liga; modelo e desligamento são opcionais ([`docs/ASSISTENTE.md`](docs/ASSISTENTE.md)) |
| `RESEND_API_KEY`, `EMAIL_FROM` | **não** | Avisos de pedido por e-mail (Resend) ([`docs/FRETE-E-AVISOS.md`](docs/FRETE-E-AVISOS.md)) |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_API_VERSION` | **não** | Avisos de pedido pelo WhatsApp (API oficial da Meta) ([`docs/FRETE-E-AVISOS.md`](docs/FRETE-E-AVISOS.md)) |
| `CRON_SECRET` | **não** | Protege as rotas agendadas `/api/avisos` e `/api/trama/sincronizar` ([`vercel.json`](vercel.json)) |
| `MELHOR_ENVIO_TOKEN`, `MELHOR_ENVIO_CONTATO`, `FRETE_CEP_ORIGEM`, `MELHOR_ENVIO_AMBIENTE`, `MELHOR_ENVIO_SERVICOS` | **não** | Frete por transportadora (Melhor Envio), desligado sem token. Não estão no `.env.example`: o que pôr em cada uma está em [`docs/FRETE-TRANSPORTADORAS.md`](docs/FRETE-TRANSPORTADORAS.md) |
| `PAYMENT_PROVIDER`, `PAYMENT_WEBHOOK_SECRET` | **não** | Pagamento online pelo banco Blue: o código já lê, mas a cobrança só liga quando a integração existir. Não configure ainda ([`docs/PAGAMENTO.md`](docs/PAGAMENTO.md)) |
| `THREE_D_MODEL_*`, `PAYMENT_SECRET_KEY`, `EMAIL_PROVIDER`, `EMAIL_API_KEY` | não | Só reservadas no `.env.example` para integrações futuras; o código não lê. Não configure |

`NEXT_PUBLIC_*` vai para o navegador: nunca coloque segredos com esse prefixo. Se um segredo vazar para o Git,
revogue/rotacione a chave — apagar o commit não basta.

## Banco de dados (Supabase)

### Local (recomendado para desenvolver e testar)

Requer Docker.

```bash
npm run db:start          # Postgres, Auth, REST e Storage locais
npm run db:reset          # aplica supabase/migrations + supabase/seed.sql
npx supabase status -o env  # mostra API_URL, ANON_KEY e SERVICE_ROLE_KEY
```

Preencha `.env.local` com esses valores (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
`SUPABASE_SERVICE_ROLE_KEY`) e crie o primeiro administrador:

```bash
npm run admin:create -- voce@empresa.com admin     # ou "editor"
```

A senha é gerada e mostrada uma vez (ou defina `ADMIN_PASSWORD=...` antes do comando). Entre em
<http://localhost:3000/admin>.

### Projeto hospedado (produção)

1. Crie um projeto no [Supabase](https://supabase.com/dashboard) (região São Paulo, `sa-east-1`, é a mais próxima).
   > Contas gratuitas têm limite de 2 projetos ativos por organização.
2. Aplique as migrações: `npx supabase link --project-ref <ref>` e `npx supabase db push`
   (ou cole `supabase/migrations/*.sql` no SQL Editor, em ordem). O bucket `product-media` é criado pela migração.
3. **Desligue o cadastro público:** Authentication → Sign In / Providers → desative “Allow new users to sign up”
   (mantenha o provedor de e-mail ligado, senão ninguém consegue entrar).
4. Crie o administrador com `npm run admin:create` (usando a URL e a service role do projeto **só no seu
   `.env.local`**).
5. Opcional: rode `supabase/seed.sql` no SQL Editor para ter os 3 produtos de demonstração (ficam em rascunho).

Papéis: **admin** publica, arquiva, exclui e converte demonstração; **editor** cria e edita rascunhos e envia para
revisão. As regras valem no banco (RLS + triggers), não só na interface.

## Cadastrando os produtos reais

1. Painel (`/admin`) → **Novo produto**: só nome e categoria. O rascunho abre na aba **Fotos e 3D**.
2. Envie as fotos do celular no estúdio (fundo limpo, fotos de catálogo e 3D) ou fotos prontas, cada uma com
   descrição. Marque “ilustrativa” quando não for foto real.
3. Preencha as abas **Informações**, **Preço** e **Detalhes** só com dados **confirmados** com o fabricante. Campo
   vazio = não aparece na loja.
4. Siga o painel **Pronto para vender** (as mesmas regras que o banco usa) e confira a **pré-visualização**.
5. Um administrador publica. Guia completo: [`docs/PAINEL.md`](docs/PAINEL.md).

<!-- kit:remover -->
## Kit para outra loja

`npm run kit:montar` gera um `.zip` com este projeto pronto para outra loja: o código (só o que está no Git, sem
segredos nem dados das contas desta loja), um roteiro para o Codex ou o Claude adaptar marca, cores e textos
([`kit/PLAYBOOK.md`](kit/PLAYBOOK.md)), o guia de onde pegar cada chave ([`kit/GUIA-DE-CHAVES.md`](kit/GUIA-DE-CHAVES.md))
e o briefing que o lojista preenche. `npm run config:verificar` confere se cada chave existe e funciona.
<!-- /kit:remover -->

## Comandos

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Desenvolvimento |
| `npm run build` / `npm start` | Build e servidor de produção |
| `npm run lint` / `npm run typecheck` | ESLint e TypeScript |
| `npm test` | Testes de regras + RLS em Postgres embutido (sem Docker) |
| `npm run test:integration` | RLS e Storage contra o Supabase local (`SUPABASE_INTEGRATION=1`) |
| `npm run test:e2e` | E2E da vitrine em modo demonstração (desktop e celular) + acessibilidade |
| `npm run test:e2e:supabase` | E2E do painel contra o Supabase local |
| `npm run check` | lint + typecheck + testes |
| `npm run db:start` / `db:reset` / `db:stop` | Supabase local |
| `npm run admin:create -- email [admin\|editor]` | Cria/atualiza conta da equipe |
| `npm run demo:assets` | Gera em `public/demo/` as ilustrações (SVG) e o modelo 3D ilustrativo (`sereno-hibrido.glb`) dos produtos placeholder de [`supabase/seed.sql`](supabase/seed.sql); não mexe nas fotos nem no 3D dos 2 produtos do modo demonstração |
| `npm run config:verificar` | Confere as chaves do `.env.local` (só leituras, sem gastar créditos) |
| `npm run kit:montar` | Gera o `.zip` do kit para outra loja (ver acima) |

Na primeira vez em uma máquina nova, rode `npx playwright install chromium` antes dos testes E2E.

## Deploy (Vercel)

<!-- kit:remover -->
**No ar:** https://www.azconfort.com.br — projeto `azconfort` na Vercel (conta `cristians-projects-006bedc2`), onde
estão os domínios `www.azconfort.com.br` e `azconfort.com.br` e as prévias dos PRs deste repositório. Qual branch
publica a produção sozinha a cada push: **a confirmar com o Cristian**. A vitrine no ar não está em modo
demonstração: esse modo põe `noindex` em todas as páginas e “Versão de demonstração” no rodapé, e a loja no ar não tem
nenhum dos dois (conferido em 29/11/2026).

**Painel online:** https://www.azconfort.com.br/admin (PIN), ligado ao projeto Supabase `cuxoes`
(`pcrxojzztizrpjwxwvhz`) da conta do Cristian, com cadastro público desligado. Antes de aplicar uma migração nova lá,
confira no documento dela se já foi aplicada e peça o ok do Cristian (ex.:
[`docs/FRETE-TRANSPORTADORAS.md`](docs/FRETE-TRANSPORTADORAS.md) registra a `20261119000300_frete_transportadoras.sql`
como não aplicada).
<!-- /kit:remover -->

1. Importe o repositório na Vercel (framework Next.js detectado automaticamente).
2. Variáveis: `NEXT_PUBLIC_SITE_URL` (URL final), `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
   Sem as do Supabase, defina `CATALOG_SOURCE=demo` para subir em modo demonstração de propósito; na produção da
   Vercel, faltar as duas sem `CATALOG_SOURCE` faz o build falhar (evita a loja no ar com `noindex` sem ninguém ver).
3. Assistente de vendas (botão "Ajuda"): Settings → Environment Variables → `ANTHROPIC_API_KEY`, marcada como
   **Sensitive** (não aparece mais nem no painel da Vercel), em Production. Variável nova só vale a partir do
   **próximo deploy** (Redeploy ou um push). Nunca com prefixo `NEXT_PUBLIC_`. Ver [`docs/ASSISTENTE.md`](docs/ASSISTENTE.md).
4. Cada pull request gera um *preview deploy*; promova a produção só depois de revisar.
5. Depois de trocar dados direto no banco (fora do painel), a vitrine atualiza em até 1 hora; pelo painel é na hora.

## Estrutura

```
app/
  (store)/            vitrine: home (grade de produtos), produtos, categorias, busca, carrinho, atendimento, políticas
  admin/              login e painel (rotas protegidas)
  api/cart/quote/     recálculo da sacola no servidor
components/           ui, layout, product, catalog, cart, admin, seo
config/               marca (brand.ts), tokens de cor, ambiente
content/              FAQ da loja
lib/
  catalog/            tipos, filtros/busca, demo, repositório, consultas em cache
  admin/              leituras e Server Actions do painel
  validation/         esquemas Zod (formulário, banco, publicação)
  supabase/ auth/ media/ cart/ seo/
supabase/             migrações, seed e config local
scripts/              criar admin, gerar assets de demonstração
tests/                unit, db (RLS/PGlite), integration, e2e, e2e-supabase
docs/                 segurança, decisões, referências de UX, IA e 3D
```

## Documentação

- [Fluxo de compra: do produto à entrega (e depois)](docs/FLUXO-DE-COMPRA.md)
- [Logística pós-compra: do pedido à entrega](docs/LOGISTICA.md)
- [Fábrica e logística: integração com o Trama](docs/INTEGRACAO-TRAMA.md)
- [Frete por região e avisos automáticos (WhatsApp e e-mail)](docs/FRETE-E-AVISOS.md)
- [Frete com transportadoras (Melhor Envio), cotado pelo CEP](docs/FRETE-TRANSPORTADORAS.md)
- [Pagamento: Pix, cartão e boleto (banco Blue)](docs/PAGAMENTO.md)
- [SEO: como colocar a loja no Google](docs/SEO.md)
- [Painel da loja: acesso por PIN, telas e cadastro](docs/PAINEL.md)
- [Checklist de segurança](docs/SEGURANCA.md)
- [Decisões, integrações pendentes e limitações conhecidas](docs/DECISOES.md)
- [Referências de UX pesquisadas](docs/REFERENCIAS-UX.md)
- [Estúdio de fotos e 3D: instalar e rodar o processador de IA](docs/ESTUDIO-IA.md)
- [Cores no Estúdio: outra cor do produto pelo GPT](docs/CORES-NO-ESTUDIO.md)
- [Assistente de vendas com IA (Claude Haiku)](docs/ASSISTENTE.md)
- [Avisos de pedido por WhatsApp e e-mail: estrutura e opções de provedor](docs/NOTIFICACOES.md)
- [Plano de IA (imagens/descrições) e 3D](docs/IA-E-3D.md)
- [Próxima fase: foto suja → foto limpa → 3D → legenda no painel](docs/PROXIMA-FASE-IA-3D.md)
- [Experiência do cliente: auditoria e prioridades (03/11/2026)](docs/EXPERIENCIA-DO-CLIENTE.md)
- [Melhoria contínua: checkout e pós-compra](docs/MELHORIA-CONTINUA.md)
- [Programa de indicação para arquitetos e designers (proposta, não implementado)](docs/PROGRAMA-INDICACAO.md)
