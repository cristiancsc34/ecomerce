/**
 * Contrato de um provedor de pagamento. Para ligar um novo (Blue, Asaas,
 * Pagar.me...), basta um arquivo em lib/payments/ que implemente este tipo e uma
 * linha no registro (lib/payments/index.ts). Nada do resto do site muda.
 */

export type PaymentProviderId = "manual" | "simulado" | "mercadopago" | "blue";

/** Situação de uma cobrança, do jeito que o banco grava (public.payment_charges). */
export type ChargeStatus = "pendente" | "pago" | "falhou" | "estornado" | "expirado";

export type ChargeInput = {
  /** Identificador nosso desta cobrança (único). O provedor devolve no aviso. */
  reference: string;
  orderCode: string;
  amountCents: number;
  /** Texto curto que aparece na página do provedor (ex.: "Pedido PED-1023 · AzConfort"). */
  description: string;
  customer: { name: string; phone: string; email: string | null };
  /** Para onde o provedor devolve o cliente depois de pagar (página do pedido). */
  returnUrl: string;
  /** Onde o provedor avisa o resultado (webhook). */
  notificationUrl: string;
};

/**
 * Cobrança criada: o cliente paga na página segura do provedor (Pix, cartão ou
 * boleto). Dados do cartão nunca passam pelo nosso servidor.
 */
export type CreatedCharge = {
  providerChargeId: string;
  checkoutUrl: string;
  expiresAt: string | null;
};

/** O que o aviso do provedor diz, depois de conferido. */
export type ChargeUpdate = {
  providerChargeId: string;
  status: ChargeStatus;
  /** Valor que o provedor diz ter recebido (o banco confere com o pedido). */
  amountCents: number | null;
};

export type PaymentProvider = {
  id: PaymentProviderId;
  /** Nome para o painel e para a documentação. */
  label: string;
  createCharge(input: ChargeInput): Promise<CreatedCharge>;
  /**
   * Confere o aviso (assinatura e, quando possível, consulta à API do provedor)
   * e devolve o que mudou, ou null quando o aviso não é sobre pagamento.
   * Lança erro se o aviso não for autêntico.
   */
  parseWebhook(request: { rawBody: string; headers: Headers; url: URL }): Promise<ChargeUpdate | null>;
};

export class PaymentConfigError extends Error {}
export class WebhookAuthError extends Error {}
