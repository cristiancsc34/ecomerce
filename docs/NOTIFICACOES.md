# Avisos de pedido por WhatsApp e e-mail (estrutura)

**Estado:** este documento traz a primeira estrutura dos avisos (fila `notification_outbox`, textos de
`lib/notifications/templates.ts`) e a pesquisa de provedores, com opções e preços abaixo para comparar. Desde então, o
checkout do site (`/finalizar`) e os avisos automáticos a cada etapa do pedido já estão no código
(`lib/notifications/order-dispatch.ts`, com Resend e a API oficial da Meta em `lib/notifications/providers.ts`): só
enviam com as chaves configuradas no servidor e o canal ligado pelo dono. Como ligar: [`FRETE-E-AVISOS.md`](FRETE-E-AVISOS.md).
O pagamento online (Mercado Pago ou Blu) confirma o pedido sozinho pelo aviso do provedor quando estiver ligado; hoje
está desligado, esperando as credenciais ([`PAGAMENTO.md`](PAGAMENTO.md)).

## Fluxo (como está hoje)

```
Nova etapa do pedido (linha em order_events: pedido feito no site, mudança no painel ou etapa vinda do Trama)
   └─▶ trigger order_events_enqueue_notifications põe 1 linha por canal em notification_outbox
       (só canal ligado pelo dono; WhatsApp só com o aceite do cliente; idempotente: a mesma etapa não duplica)
         └─▶ o servidor chama claim_notifications logo depois da mudança (kickOrderNotifications)
             e na rota agendada /api/avisos, uma vez por dia (vercel.json)
               └─▶ dispatchClaimed(linhas, provedores) envia e devolve o que gravar:
                     enviado │ nova tentativa (espera mínima de 1 min, 5 min, 30 min, 2 h) │ falha após 5 tentativas
```

Eventos: um por etapa do pedido (`pedido_` + etapa, ex.: `pedido_recebido`, `pedido_pago`, `pedido_entregue`). A
lista completa e os textos dos modelos de WhatsApp estão em [`FRETE-E-AVISOS.md`](FRETE-E-AVISOS.md). A primeira
estrutura deste documento previa só três eventos (`pedido_confirmado`, `pedido_enviado` e `pedido_entregue`), disparados
pelo webhook de pagamento e processados por um agendador a cada minuto; não é mais assim.

## O que já existe

| Peça | Arquivo |
| --- | --- |
| Tipos (pedido, mensagem, provedor) | `lib/notifications/types.ts` |
| Textos em português (e-mail texto + HTML, WhatsApp com modelo) | `lib/notifications/templates.ts` |
| Fila: plano idempotente + envio com novas tentativas | `lib/notifications/outbox.ts` |
| Provedores: de teste (não envia nada), Resend (e-mail) e API oficial da Meta (WhatsApp) | `lib/notifications/providers.ts` |
| Tabela `notification_outbox` + `claim_notifications()` | `supabase/migrations/20261029000100_notification_outbox.sql` |
| Testes | `tests/unit/notifications.test.ts`, `tests/db/notifications.test.ts` |

Regras já aplicadas:

- **Sem inventar:** a mensagem só cita itens, valores e código do pedido. Frete só aparece se informado; prazo de
  entrega nunca é prometido; rastreio só com link `https`.
- **WhatsApp só com consentimento** marcado no checkout (`whatsappOptIn`) e número válido com DDI. E-mail só se válido.
- **Segurança:** HTML do e-mail escapado; a tabela só é acessível pela chave de serviço (RLS ligado, sem políticas;
  visitante e equipe logada recebem “permissão negada”).
- **LGPD:** a fila guarda contato do cliente — apagar avisos enviados após 90 dias (tarefa do processador).

Exemplo do aviso de pedido confirmado:

> Olá, Maria!
> Pagamento confirmado! Recebemos o seu pedido PED-1042.
>
> 1× (nome do produto) — (preço do item no pedido)
> Total: (total do pedido)
>
> Qualquer dúvida, é só responder esta mensagem. Obrigado por comprar na AzConfort!

O código do pedido segue o formato do banco (`PED-` + número, começando em 1001) e o nome da loja vem de
`config/brand.ts`.

## Opções de provedor (para escolher)

Preços pesquisados em 27/10/2026 em fontes secundárias — **confirmar na página oficial antes de contratar**.

### WhatsApp

| Opção | Como cobra | Prós | Contras |
| --- | --- | --- | --- |
| **API oficial da Meta (WhatsApp Cloud API)** — direto ou via parceiro (Twilio, Zenvia, Take Blip…) | Por mensagem de modelo entregue; “utilidade” (aviso de pedido) fica por volta de **R$ 0,04–0,08** por mensagem no Brasil; cobrança em reais desde 2026 | Oficial, número verificado, sem risco de bloqueio por uso indevido | Cada modelo de mensagem precisa ser aprovado pela Meta; cadastro da empresa no Meta Business |
| API não oficial (ex.: Z-API, que conecta o WhatsApp Web) | Fixo, ~**R$ 97–99/mês** por número, mensagens ilimitadas | Simples de começar | Fora das regras do WhatsApp: risco de o número ser bloqueado; sem selo verificado. **Não recomendado** para avisos de compra |

**Recomendação:** API oficial (Cloud API). Com poucos pedidos, o custo é de centavos por aviso.

### E-mail

| Opção | Como cobra | Observação |
| --- | --- | --- |
| **Resend** | Grátis até **3.000 e-mails/mês (100/dia)**; Pro **US$ 20/mês** para 50 mil | Simples de integrar; exige verificar o domínio (SPF/DKIM) |
| Amazon SES | Por e-mail enviado, muito barato em volume | Mais configuração (conta AWS, sair do “sandbox”) |

**Recomendação:** Resend no começo (o plano grátis cobre o início da loja).

## O que falta para ligar

Já feito desde a primeira versão deste documento: o checkout do site com a caixa de aceite do WhatsApp
(`components/checkout/checkout-view.tsx`), os provedores reais em `lib/notifications/providers.ts`
(`configuredProviders()`, chaves só no servidor) e a rota agendada que processa a fila (`app/api/avisos/route.ts`,
`vercel.json`). Falta:

1. Escolher os provedores, criar as contas, aprovar na Meta os modelos de WhatsApp (pt_BR; a lista atual, um por etapa
   do pedido, está em [`FRETE-E-AVISOS.md`](FRETE-E-AVISOS.md)) e verificar o domínio de e-mail.
2. Configurar as chaves na Vercel e ligar os canais no painel (**Entrega e avisos**).
3. Pagamento online com **aviso conferido** (Mercado Pago ou Blu): espera as credenciais ([`PAGAMENTO.md`](PAGAMENTO.md)).

Fontes de preço: [Meta — preços da plataforma WhatsApp Business](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing),
[Kommo — novas regras de cobrança](https://support.kommo.com/docs/updated-pricing-rules-for-whatsapp-business.md),
[MessageCentral — preços no Brasil](https://www.messagecentral.com/blog/whatsapp-business-api-pricing-brazil),
[Hyperleap — calculadora Brasil 2026](https://hyperleap.ai/whatsapp-pricing-calculator-brazil),
[Cupom Online — comparativo de APIs](https://cupomonline.com.br/melhores-api-whatsapp/),
[Costbench — plano grátis da Resend](https://costbench.com/software/email-api/resend/free-plan/),
[UseCarly — preços da Resend 2026](https://www.usecarly.com/blog/resend-pricing/).
