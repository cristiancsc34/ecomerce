# Pagamento online (plugável)

**Hoje:** o cliente escolhe Pix, cartão ou boleto no `/finalizar` e a loja envia a cobrança e confirma o pagamento pelo
painel (modo **manual**). A Blu está integrada e espera as credenciais (passo a passo abaixo). O código já está pronto para cobrar online assim que o provedor for escolhido: trocar de
provedor é trocar variáveis na Vercel, sem mexer no site.

## Como funciona

1. O cliente fecha o pedido no site (o valor é calculado no banco).
2. Na página do pedido aparece o pagamento: o servidor cria a cobrança no provedor com o valor do banco (nunca o do
   navegador). Com a **Blu**, o cliente escolhe **Pix** (QR Code e copia e cola ali mesmo, na página do pedido) ou
   **cartão** (página segura da Blu em outra aba). Nos outros provedores, **Pagar agora** leva à página do provedor.
   Dados do cartão nunca passam pelo nosso servidor.
3. O provedor avisa o resultado em `/api/pagamentos/aviso?provedor=...`. O servidor confere a assinatura (ou o segredo
   da URL), consulta a situação na API do provedor e grava pela função `public.confirm_order_payment`, que confere o
   valor e passa o pedido de **recebido** para **pago** uma vez só (aviso repetido não muda nada). Enquanto o cliente
   está na página do pedido, ela pergunta ao servidor de tempos em tempos, e o servidor consulta a Blu: o pedido vira
   pago mesmo se o aviso atrasar. O navegador nunca confirma pagamento.
4. Pedido pago segue o fluxo normal: avisos ao cliente e envio ao Trama.

**Quando algo não bate**, o aviso é aceito (o provedor não fica reenviando) e o alerta vai para as **observações
internas do pedido** no painel (o cliente não vê):

- **Valor diferente do pedido:** o pedido **não** vira pago e a cobrança fica como `divergente`. Confira no provedor.
- **Estorno depois de pago:** o pedido continua como está e a cobrança fica como `estornado`. Confira e, se for o caso,
  cancele o pedido no painel.
- Aviso atrasado de pendente, recusado ou expirado não desfaz um pagamento já confirmado.

`PAYMENT_PROVIDER` com um nome que não existe não liga nada: fica como sem cobrança online, com o estado `invalido`
na configuração (não se confunde com o modo simulado).

## Provedores

| `PAYMENT_PROVIDER` | Situação | Variáveis (só no servidor, nunca `NEXT_PUBLIC_`) |
| --- | --- | --- |
| vazio ou `manual` | Padrão. Sem cobrança online | nenhuma |
| `simulado` | Pronto. Página de teste com Aprovar/Recusar. **Nunca liga na produção** | `SUPABASE_SERVICE_ROLE_KEY` |
| `mercadopago` | Pronto (Checkout Pro). Conferir com credenciais de teste antes de ligar | `SUPABASE_SERVICE_ROLE_KEY`, `MERCADOPAGO_ACCESS_TOKEN`, `MERCADOPAGO_WEBHOOK_SECRET` |
| `blu` (ou `blue`) | Pronto (Pix na página do pedido e cartão por link de pagamento). Testar em homologação antes de ligar | `SUPABASE_SERVICE_ROLE_KEY`, `BLU_API_TOKEN`, `BLU_WEBHOOK_SECRET`, `BLU_AMBIENTE` (opcionais: `BLU_MAX_PARCELAS`, `BLU_PIX_VALIDADE_DIAS`, `BLU_API_URL`) |

Tudo depende da migração `supabase/migrations/20261202000200_pagamento_online.sql` aplicada no Supabase (tabela de
cobranças e a função de confirmação). Sem ela, deixe `PAYMENT_PROVIDER` vazio.

### Mercado Pago (passo a passo)

1. Entre em mercadopago.com.br/developers com a conta da loja (CNPJ) → **Suas integrações** → **Criar aplicação**
   (produto: Checkout Pro).
2. **Credenciais de produção** → copie o **Access Token** (`APP_USR-...`). Para testar antes, use o de teste (`TEST-...`).
3. **Webhooks** → URL `https://www.azconfort.com.br/api/pagamentos/aviso?provedor=mercadopago`, evento **Pagamentos**
   → salve e copie a **assinatura secreta**.
4. Na Vercel (Settings → Environment Variables, marcadas como **Sensitive**): `PAYMENT_PROVIDER=mercadopago`,
   `MERCADOPAGO_ACCESS_TOKEN`, `MERCADOPAGO_WEBHOOK_SECRET` e `SUPABASE_SERVICE_ROLE_KEY` (já existe em produção).
5. Novo deploy. Faça um pedido de valor baixo, pague e confira no painel que ele passou para **Pagamento confirmado**.

### Blu (passo a passo)

Documentação da API: https://integracao.useblu.com.br (API Pix Blu e API Link de Pagamento). Código em
`lib/payments/blu.ts` e `lib/payments/blu-config.ts`.

**O que o cliente vê**, na página do pedido:

- **Pix:** valor, botão **Copiar código Pix** em destaque (no celular não dá para ler o QR Code da própria tela),
  passo a passo e QR Code para quem paga de outro aparelho. A página avisa sozinha quando o pagamento cai.
- **Cartão de crédito:** botão **Abrir página de pagamento** (página segura da Blu, em outra aba, em até
  `BLU_MAX_PARCELAS` vezes). Quando o cliente volta para a aba do pedido, ela confere e mostra **Pagamento confirmado**.
- Quem volta depois encontra o mesmo Pix (não gera outro). Pix vencido: a página pede para gerar um novo.
- **Pagar de outra forma** volta para a escolha e a página continua conferindo a cobrança anterior (se ela cair, avisa).
  Antes de abrir outra cobrança, o servidor confere as abertas na Blu; se não conseguir conferir, não abre outra.
- Pagamento em conferência (valor diferente ou estorno): a página pede para não pagar de novo e não oferece outra
  cobrança até a equipe resolver.
- A Blu não tem boleto nessas APIs: a página indica o WhatsApp da loja para outras formas.

**Como o servidor confere:**

- Pix: `POST /b2b/pix/` cria a cobrança (valor do banco, validade em dias no fuso de Brasília, nossa referência em
  `description_internal`) e `GET /b2b/pix/{transaction_token}` traz o copia e cola e diz se foi pago. O valor pago é o
  que entrou de verdade (`payment_inbounds`). Devolução confirmada do valor inteiro vira **estorno**.
- Cartão: `POST /b2b/payment_links` cria o link (documento CPF, sem e-mail e telefone do cliente) e
  `GET /b2b/payment_links/{id}` diz se foi pago (`paid`) ou venceu (`expired`).
- Aviso de link: a URL tem um segredo (a Blu não assina os avisos); o servidor consulta o link na API antes de gravar.
  Link que o site não criou (feito à mão no portal da Blu) é ignorado, sem pedir reenvio.
- Aviso de Pix pago: não traz o identificador da cobrança, então o servidor consulta na Blu as cobranças Pix pendentes
  (primeiro todas as do mesmo valor, filtradas no banco) e grava a que estiver paga. Se não achar o pagamento e alguma
  consulta falhar, responde erro para a Blu reenviar.
- Pagamento em dobro (o cliente pagou o Pix e o cartão, ou pagou um Pix de pedido já cancelado): a cobrança fica paga,
  o pedido não muda e a equipe vê o alerta nas observações internas do pedido para devolver o valor
  (migração `20261202000300_pagamento_em_dobro.sql`).
- Uma vez por dia, junto com `/api/avisos`, o servidor confere as cobranças pendentes (aviso perdido, Pix vencido).
  Também dá para chamar `/api/pagamentos/conferir` com `Authorization: Bearer <CRON_SECRET>`.

**Para ligar:**

1. Pedir à Blu (executivo de contas ou time de integração): token de integração de **homologação** e de
   **produção**, liberação da API Pix (precisa de chave Pix na conta Blu) e da API de Link de Pagamento.
2. Gerar o segredo do aviso (pelo menos 24 letras e números), por exemplo com `openssl rand -hex 24`.
3. Pedir à Blu para cadastrar a URL de aviso (Pix e Link de Pagamento) em cada ambiente, cada uma com o seu segredo:
   - **homologação** → o endereço fixo da prévia na Vercel (domínio da branch), com o segredo do Preview e, se a prévia
     tiver Deployment Protection, o parâmetro de liberação para automação
     (`&x-vercel-protection-bypass=CHAVE_DE_LIBERACAO`):
     `https://ENDERECO-DA-PREVIA/api/pagamentos/aviso?provedor=blu&segredo=SEGREDO_DO_PREVIEW`
   - **produção** → `https://www.azconfort.com.br/api/pagamentos/aviso?provedor=blu&segredo=SEGREDO_DA_PRODUCAO`
4. Na Vercel, ambiente **Preview**, só na branch da prévia do passo 3 (as outras prévias seguem como estão):
   `PAYMENT_PROVIDER=blu`, `BLU_AMBIENTE=homologacao`, `BLU_API_TOKEN` (de homologação), `BLU_WEBHOOK_SECRET` e
   `SUPABASE_SERVICE_ROLE_KEY`. Token e chave como **Sensitive**. O `BLU_WEBHOOK_SECRET` da homologação pode ficar
   **Encrypted**, para ler o valor na hora de montar a URL do passo 3 (Sensitive não mostra o valor depois de salvo).
   Homologação **nunca** liga na produção (o cliente acharia que pagou), nem por `BLU_AMBIENTE` nem por `BLU_API_URL`.
5. Na prévia: pedido de valor baixo → Pix → pagar pelo ambiente de homologação da Blu → conferir que a página do pedido
   mostra **Pagamento confirmado** e que o painel mostra o pedido pago. Repetir com cartão (aprovado e vencido).
6. Disparar o aviso de teste da Blu (`PUT /b2b/webhook/pix` e `PUT /b2b/webhook`, na documentação) e conferir nos logs
   da Vercel **da prévia** a resposta 200 (o aviso da homologação vai para o endereço da prévia do passo 3). Sem a
   liberação para automação, a Deployment Protection barra o aviso: nesse caso, na homologação a confirmação vem só
   pela consulta da página do pedido.
7. Produção: as mesmas variáveis no ambiente **Production**, com `BLU_AMBIENTE=producao` e o token de produção.

**Perguntas em aberto para a Blu** (o código já trata cada uma de forma segura, mas convém confirmar):

- O link de pagamento usa o token **sem** `Bearer` (como na documentação) e o Pix **com** `Bearer`? Se o link responder
  401, é isso.
- O `amount` do link de pagamento vem em reais (`"4500.0"`) e é o valor pago? A documentação não mostra o valor pago do
  link. Se vier em outra unidade, o pedido **não** vira pago (fica `divergente` com alerta no painel).
- Qual campo do aviso de Pix pago liga ao `transaction_token` da cobrança (`debt_id`?). Hoje o servidor consulta as
  pendentes.
- Quais são todas as situações do Pix e do link (a documentação só cita `active`, `paid` e `expired`)?
- O aviso chega por `POST` ou `PUT`? (O servidor aceita os dois.) Tem reenvio se a loja responder erro?
- `document_type` aceita `CPF` em maiúsculas? Existe limite de tamanho para `description`? Limite de requisições?
- É preciso IP fixo para chamar a API?

**Decisões da loja antes de ligar:** quantas parcelas no cartão (`BLU_MAX_PARCELAS`, padrão 12) e se o juro do
parcelamento fica com o cliente (`issuer_rate_forwarding`, hoje desligado: confirmar com a Blu o que isso muda na
tarifa); validade do Pix (`BLU_PIX_VALIDADE_DIAS`, padrão 1 dia).

### Outro provedor (Asaas, Pagar.me...)

Um arquivo em `lib/payments/` com as funções do contrato (`lib/payments/types.ts`), como `lib/payments/mercadopago.ts`
ou `lib/payments/blu.ts`:

- `createCharge`: cria a cobrança no provedor com o valor e a nossa referência e devolve o link da página de pagamento
  (ou, como o Pix da Blu, o copia e cola);
- `parseWebhook`: confere a assinatura do aviso, consulta a situação na API e devolve `pago`, `falhou`, `estornado`...
- opcional `checkStatus`: consulta uma cobrança (a página do pedido acompanha o pagamento e a conferência diária usa).

Depois, registrar o nome em `lib/payments/config.ts` (variáveis obrigatórias) e em `lib/payments/index.ts`. Nada mais
no site muda. Testes com o provedor simulado por `fetch` falso, como em `tests/unit/pagamento-blu.test.ts`.

## Testar na prévia, sem dinheiro

1. Migrações aplicadas no banco da prévia (`20261202000200_pagamento_online.sql` e
   `20261202000300_pagamento_em_dobro.sql`), só com o ok do Cristian.
2. Na Vercel, ambiente **Preview**, só na branch que vai testar: `PAYMENT_PROVIDER=simulado` e
   `SUPABASE_SERVICE_ROLE_KEY`.
3. Faça um pedido → **Pagar agora** → página "Pagamento de TESTE" → **Aprovar** → o pedido vira pago.

## Perguntas para outro banco

- Tem página de pagamento hospedada (link) com Pix, boleto e cartão parcelado?
- Envia aviso de pagamento (webhook)? Como é a assinatura?
- Dá para consultar a situação de uma cobrança pela API?
- Tem ambiente de testes (sandbox)? Quais as tarifas por Pix, boleto e cartão?
