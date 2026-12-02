# Pagamento online (plugável)

**Hoje:** o cliente escolhe Pix, cartão ou boleto no `/finalizar` e a loja envia a cobrança e confirma o pagamento pelo
painel (modo **manual**). O código já está pronto para cobrar online assim que o provedor for escolhido: trocar de
provedor é trocar variáveis na Vercel, sem mexer no site.

## Como funciona

1. O cliente fecha o pedido no site (o valor é calculado no banco).
2. Na página do pedido aparece **Pagar agora**: o servidor cria a cobrança no provedor com o valor do banco (nunca o do
   navegador) e manda o cliente para a página segura do provedor (Pix, cartão ou boleto). Dados do cartão nunca passam
   pelo nosso servidor.
3. O provedor avisa o resultado em `/api/pagamentos/aviso?provedor=...`. O servidor confere a assinatura, consulta a
   situação na API do provedor e grava pela função `public.confirm_order_payment`, que confere o valor e passa o pedido
   de **recebido** para **pago** uma vez só (aviso repetido não muda nada). O retorno do navegador nunca confirma.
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
| `blue` | Falta a documentação da API do banco | `PAYMENT_BLUE_API_KEY`, `PAYMENT_WEBHOOK_SECRET` (e `PAYMENT_BLUE_API_URL`, se o banco pedir) |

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

### Outro provedor (Blue, Asaas, Pagar.me...)

Um arquivo em `lib/payments/` com duas funções, como `lib/payments/mercadopago.ts`:

- `createCharge`: cria a cobrança no provedor com o valor e a nossa referência e devolve o link da página de pagamento;
- `parseWebhook`: confere a assinatura do aviso, consulta a situação na API e devolve `pago`, `falhou`, `estornado`...

Depois, registrar o nome em `lib/payments/config.ts` (variáveis obrigatórias) e em `lib/payments/index.ts`. Nada mais
no site muda. Testes com o provedor simulado por `fetch` falso, como em `tests/unit/pagamento.test.ts`.

## Testar na prévia, sem dinheiro

1. Migração aplicada no banco da prévia.
2. Na Vercel, ambiente **Preview**: `PAYMENT_PROVIDER=simulado` e `SUPABASE_SERVICE_ROLE_KEY`.
3. Faça um pedido → **Pagar agora** → página "Pagamento de TESTE" → **Aprovar** → o pedido vira pago.

## Perguntas para o banco (Blue ou outro)

- Tem página de pagamento hospedada (link) com Pix, boleto e cartão parcelado?
- Envia aviso de pagamento (webhook)? Como é a assinatura?
- Dá para consultar a situação de uma cobrança pela API?
- Tem ambiente de testes (sandbox)? Quais as tarifas por Pix, boleto e cartão?
