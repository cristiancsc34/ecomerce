# Checklist do lançamento (vendas a partir de 11/01/2027)

O código fica pronto para as três peças que chegam em cima da hora (produtos, pagamento e transportadora). Cada uma
liga sem programar: planilha no painel, variáveis na Vercel ou uma lista de cidades. Variável nova na Vercel só vale
depois de um **novo deploy**. Segredo nunca vai para o chat nem para o repositório: só no painel da Vercel, marcado
como **Sensitive**.

## Atenção: merge na base é deploy de produção

Desde 03/12/2026 a produção da Vercel publica a branch `claude/azconfort-loja-real` (registrado no PR #52, que atualiza
o [`INFRA.md`](INFRA.md); até ele entrar, o `INFRA.md` da base ainda mostra a situação antiga): **todo
merge na base vai direto para www.azconfort.com.br**. Por isso a ordem dos merges importa.

Ordem sugerida (conferida em 03/12/2026):

1. **#52** (docs da infraestrutura) e, logo depois, **#55** (este checklist): só documentação, sem risco para o site.
   O #55 depende do #52 para não contradizer o `INFRA.md`.
2. **#37 trava de indexação**, antes de publicar qualquer produto. Hoje o `robots.txt` do site libera o Google.
3. **#47** (pendências da revisão) e **#48** (mensagens de erro do Tripo): não mudam nada que o cliente veja.
4. **#46** botões Publicar e Tirar da loja no painel.
5. **#41** frete só nas cidades atendidas. Antes, cadastrar no painel a forma de entrega com valor 0 (seção Logística):
   sem ela, cidade atendida continua com frete a combinar.
6. **#39** importar produtos por planilha, depois do ok de preço e estoque na issue #43.
7. **#38** vitrine de demonstração, depois do #37 e com a migração `20261202000100_vitrine_demo` aplicada no banco da
   produção. Sem a migração, nada muda na vitrine.
8. **#40** pagamento plugável e, quando a homologação com a Blu passar, o **#54** (Blu).
9. **#32** SEO e guias (espera a aprovação dos textos).

## 1. Já dá para fazer (dezembro)

Já feito, segundo o PR #52 (atualização do [`INFRA.md`](INFRA.md)) e o PR #54 (não conferi o banco daqui):

- [x] `ADMIN_PIN` trocado (02/12) e produção publicando a base (03/12).
- [x] Banco novo da produção (`sefoubkgoorqkaexbian`) com as migrações do tronco e a `20261202000200_pagamento_online`.

Falta:

- [ ] Criar `CRON_SECRET` na Vercel (avisos automáticos, sincronização com o Trama e conferência diária das cobranças
  online; sem ela, as rotas respondem 401). Obrigatória antes de ligar o pagamento online.
- [ ] Banco da produção: aplicar `20261202000100_vitrine_demo` (PR #38) só se for usar a vitrine de demonstração, e
  `20261202000300_pagamento_em_dobro` (PR #54) antes de ligar a Blu. Sempre com backup antes.
- [ ] Banco das prévias (`cuxoes`): aplicar as migrações do tronco que faltam (pelo menos `20261119000300` e
  `20261120000100`) e as de pagamento, para testar a homologação da Blu.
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

O pagamento de verdade vai ser pela **Blu** (PR #54, em rascunho até chegar o token de homologação; passo a passo no
`PAGAMENTO.md` do PR). O Mercado Pago fica como alternativa pronta.

Mercado Pago ([`PAGAMENTO.md`](PAGAMENTO.md)):

- [ ] Criar a aplicação (Checkout Pro) na conta da loja e copiar o **Access Token** de produção.
- [ ] Cadastrar o webhook `https://www.azconfort.com.br/api/pagamentos/aviso?provedor=mercadopago` (evento Pagamentos)
  e copiar a **assinatura secreta**.
- [ ] Na Vercel (Production): `PAYMENT_PROVIDER=mercadopago`, `MERCADOPAGO_ACCESS_TOKEN`, `MERCADOPAGO_WEBHOOK_SECRET`
  (a `SUPABASE_SERVICE_ROLE_KEY` já existe em produção).
- [ ] Novo deploy.

Outro banco (Blue, Asaas, Pagar.me): mandar a documentação da API. É um arquivo novo em `lib/payments/`.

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
