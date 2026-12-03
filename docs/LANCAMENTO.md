# Checklist do lançamento (vendas a partir de 11/01/2027)

O código fica pronto para as três peças que chegam em cima da hora (produtos, pagamento e transportadora). Cada uma
liga sem programar: planilha no painel, variáveis na Vercel ou uma lista de cidades. Variável nova na Vercel só vale
depois de um **novo deploy**. Segredo nunca vai para o chat nem para o repositório: só no painel da Vercel, marcado
como **Sensitive**.

## 1. Já dá para fazer (dezembro)

- [ ] Revisar e decidir os PRs abertos contra `claude/azconfort-loja-real`:
  - #35 (CI do PIN), #36 (textos), #32 (SEO e guias, espera a aprovação dos textos)
  - #37 trava de indexação (`ALLOW_INDEXING`)
  - #38 vitrine com os produtos de demonstração
  - #39 importar produtos por planilha
  - #40 pagamento online plugável
  - #41 frete grátis só nas cidades atendidas
- [ ] Trocar o `ADMIN_PIN` na Vercel e fazer um novo deploy.
- [ ] Criar `CRON_SECRET` na Vercel (avisos automáticos, sincronização com o Trama e conferência diária das cobranças
  online; sem ela, as rotas respondem 401). Obrigatória antes de ligar o pagamento online.
- [ ] Aplicar no Supabase as migrações pendentes, nesta ordem (com backup antes):
  `20261119000100_frete_e_pagamento_no_checkout`, `20261119000200_publicar_sem_preco`,
  `20261119000300_frete_transportadoras`, `20261120000100_categorias_seo`, `20261202000100_vitrine_demo` (PR #38),
  `20261202000200_pagamento_online` (PR #40), `20261202000300_pagamento_em_dobro` (Blu, PR da issue #53).
- [ ] Dados da empresa em `config/brand.ts`: razão social, CNPJ, endereço, WhatsApp, e-mail (issues #6 e #13).
  Campo vazio fica escondido na loja.
- [ ] Revisão jurídica das políticas (entrega, trocas, privacidade, termos).
- [ ] `TRIPO_API_KEY` na Vercel, se todos os produtos vão ter 3D (issue #30). **Depende do ok do Cristian para o 3D**
  (CLAUDE.md: nada de guia visual nem de 3D sem aprovação) e é variável de ambiente, que também precisa do ok dele.

## 2. Quando cada peça chegar

### Produtos (catálogo)

- [ ] Painel → Produtos → **Importar planilha** → baixar o modelo → preencher → salvar em CSV
  ([`IMPORTAR-PRODUTOS.md`](IMPORTAR-PRODUTOS.md)).
- [ ] Juntar as fotos com os nomes da coluna `fotos` e importar CSV + fotos. Corrigir o que o relatório apontar.
- [ ] Abrir cada rascunho, conferir a pré-visualização e publicar (só com preço, descrição e foto principal).

### Pagamento

Mercado Pago ([`PAGAMENTO.md`](PAGAMENTO.md)):

- [ ] Criar a aplicação (Checkout Pro) na conta da loja e copiar o **Access Token** de produção.
- [ ] Cadastrar o webhook `https://www.azconfort.com.br/api/pagamentos/aviso?provedor=mercadopago` (evento Pagamentos)
  e copiar a **assinatura secreta**.
- [ ] Na Vercel (Production): `PAYMENT_PROVIDER=mercadopago`, `MERCADOPAGO_ACCESS_TOKEN`, `MERCADOPAGO_WEBHOOK_SECRET`
  (a `SUPABASE_SERVICE_ROLE_KEY` já existe em produção).
- [ ] Novo deploy.

Blu (issue #53, passo a passo em [`PAGAMENTO.md`](PAGAMENTO.md)):

- [ ] Homologação feita na prévia (token de homologação da Blu, aviso cadastrado com a liberação da Vercel).
- [ ] Migrações `20261202000200` e `20261202000300` aplicadas e `CRON_SECRET` criada.
- [ ] Na Vercel, **só em Production**: `PAYMENT_PROVIDER=blu`, `BLU_AMBIENTE=producao`, `BLU_API_TOKEN` (de produção)
  e `BLU_WEBHOOK_SECRET` (novo, diferente do da prévia). Depois, novo deploy.
- [ ] A Blu cadastra o aviso de produção: `https://www.azconfort.com.br/api/pagamentos/aviso?provedor=blu&segredo=...`.
- [ ] A Blu não avisa estorno: conferir no portal da Blu antes de enviar cada pedido pago.

Outro banco (Asaas, Pagar.me): mandar a documentação da API. É um arquivo novo em `lib/payments/`.

Para testar antes, sem dinheiro: no ambiente **Preview** da Vercel, `PAYMENT_PROVIDER=simulado` e
`SUPABASE_SERVICE_ROLE_KEY`.

### Logística (transportadora)

- [ ] Confirmar com a Valencia a lista de cidades (Curitiba entra? 105 ou 109?) e ajustar
  `lib/shipping/served-cities.ts` ([`FRETE-CIDADES-ATENDIDAS.md`](FRETE-CIDADES-ATENDIDAS.md)).
- [ ] Painel → **Entrega e avisos** → forma "Frete grátis (cidades atendidas)", valor **0**, CEPs
  `80000-000 a 87999-999`.
- [ ] Outra transportadora que cobra frete: cadastrar a forma com o valor no painel, ou ligar o Melhor Envio
  (`MELHOR_ENVIO_TOKEN`, `MELHOR_ENVIO_CONTATO`, caixas dos produtos no painel;
  [`FRETE-TRANSPORTADORAS.md`](FRETE-TRANSPORTADORAS.md)).
- [ ] Fábrica e estoque pelo Trama, se for usar: `TRAMA_API_URL`, `TRAMA_API_KEY`, `TRAMA_WEBHOOK_SEGREDO`
  ([`INTEGRACAO-TRAMA.md`](INTEGRACAO-TRAMA.md)).

### Avisos ao cliente (opcional no primeiro dia)

- [ ] E-mail: `RESEND_API_KEY` e `EMAIL_FROM` (domínio verificado). WhatsApp: `WHATSAPP_TOKEN`,
  `WHATSAPP_PHONE_NUMBER_ID` ([`NOTIFICACOES.md`](NOTIFICACOES.md)). Depois ligar em Entrega e avisos.

## 3. No dia (11/01)

- [ ] Painel → Produtos → **Tirar demonstrações da loja**.
- [ ] Conferir que os produtos reais estão publicados e aparecem na vitrine.
- [ ] Na Vercel (Production): `ALLOW_INDEXING=true` e conferir `CATALOG_SOURCE=supabase`.
- [ ] Novo deploy de produção.
- [ ] Pedido de teste de valor baixo no celular: CEP de cidade atendida, pagar, ver **Pagamento confirmado** no painel.
  Depois cancelar e estornar no provedor.
- [ ] Tentar um CEP fora da área (ex.: São Paulo): o checkout precisa bloquear.
- [ ] Search Console: enviar `https://www.azconfort.com.br/sitemap.xml` ([`SEO.md`](SEO.md)).
- [ ] Conferir o endereço com `http://` (em 20/11 respondia erro 500; o com `https://` funciona). Ajuste de domínio ou
  DNS na Vercel.

## Se algo der errado

- Pagamento: apagar `PAYMENT_PROVIDER` na Vercel e fazer novo deploy. A loja volta a confirmar pelo painel.
- Loja no Google antes da hora: apagar `ALLOW_INDEXING` e fazer novo deploy.
- Deploy com problema: Vercel → Deployments → promover o anterior.
