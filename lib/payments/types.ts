/**
 * Contrato de um provedor de pagamento. Para ligar um novo (Asaas, Pagar.me...),
 * basta um arquivo em lib/payments/ que implemente este tipo e uma linha no
 * registro (lib/payments/index.ts). Nada do resto do site muda.
 */

export type PaymentProviderId = "manual" | "simulado" | "mercadopago" | "blu";

/** Situação de uma cobrança, do jeito que o banco grava (public.payment_charges). */
export type ChargeStatus = "pendente" | "pago" | "falhou" | "estornado" | "expirado";

/**
 * Formas que o cliente escolhe na página do pedido quando o provedor cobra cada uma de um jeito (ex.: Blu: Pix com
 * QR Code na própria página, cartão na página segura do banco). Provedor com uma página única para tudo (Mercado
 * Pago, simulado) não declara formas.
 */
export type OnlineMethod = "pix" | "cartao";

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
  /** Forma escolhida pelo cliente. Só vem preenchida para provedor que declara `methods`. */
  method?: OnlineMethod | null;
};

/** Pix para pagar na própria página do pedido. */
export type PixCharge = {
  /** Código "copia e cola" (EMV). O QR Code é gerado a partir dele. */
  copyPaste: string;
  /** Data e hora limite (ISO) ou null quando o provedor não informa. */
  expiresAt: string | null;
};

/**
 * Cobrança criada. Com `checkoutUrl`, o cliente paga na página segura do provedor (dados do cartão nunca passam pelo
 * nosso servidor). Com `pix`, o cliente paga pelo QR Code ou copia e cola na própria página do pedido.
 */
export type CreatedCharge = {
  providerChargeId: string;
  checkoutUrl: string | null;
  expiresAt: string | null;
  pix?: PixCharge | null;
};

/** O que o aviso (ou a consulta) do provedor diz, depois de conferido. */
export type ChargeUpdate = {
  providerChargeId: string;
  status: ChargeStatus;
  /** Valor que o provedor diz ter recebido (o banco confere com o pedido). */
  amountCents: number | null;
};

/** Situação atual consultada na API do provedor (e, para Pix ainda aberto, o código para pagar). */
export type ChargeLookup = ChargeUpdate & { pix?: PixCharge | null };

/**
 * Aviso que não diz qual cobrança mudou (ex.: Pix pago na Blu, que não traz o nosso identificador): o servidor
 * consulta na API do provedor as cobranças pendentes recentes.
 */
export type WebhookReconcile = {
  reconcile: true;
  /** Só as cobranças desta forma (ex.: "pix"). */
  method?: OnlineMethod;
  /** Valor que o aviso diz ter sido pago: consulta primeiro as pendentes com esse valor. */
  amountCents?: number | null;
};

export type PaymentProvider = {
  id: PaymentProviderId;
  /** Nome para o painel e para a documentação. */
  label: string;
  /** Formas que o cliente escolhe na página do pedido (ausente = página única do provedor para tudo). */
  methods?: readonly OnlineMethod[];
  /** Máximo de parcelas no cartão, quando a loja define (mostrado ao cliente na escolha da forma). */
  maxInstallments?: number;
  createCharge(input: ChargeInput): Promise<CreatedCharge>;
  /**
   * Confere o aviso (assinatura ou segredo e, quando possível, consulta à API do provedor) e devolve o que mudou,
   * `{ reconcile: true }` quando é preciso consultar as pendentes, ou null quando o aviso não é sobre pagamento.
   * Lança WebhookAuthError se o aviso não for autêntico.
   */
  parseWebhook(request: { rawBody: string; headers: Headers; url: URL }): Promise<ChargeUpdate | WebhookReconcile | null>;
  /**
   * Consulta a situação de uma cobrança na API do provedor (a verdade vem de lá, nunca do navegador). Usada pela
   * página do pedido enquanto o cliente paga, pelo aviso sem identificador e pela conferência diária.
   */
  checkStatus?(providerChargeId: string): Promise<ChargeLookup>;
  /** Forma de uma cobrança já criada (provedor com `methods`). */
  methodOf?(providerChargeId: string): OnlineMethod | null;
  /** Começo do identificador das cobranças de uma forma (ex.: "pix:"), para filtrar no banco. */
  chargeIdPrefix?(method: OnlineMethod): string;
};

export class PaymentConfigError extends Error {}
export class WebhookAuthError extends Error {}
/** O aviso fala de uma cobrança que o site não registrou (ex.: link criado à mão no portal do provedor). */
export class ChargeNotFoundError extends Error {}
/** Erro da API do provedor (status HTTP; 0 = sem resposta). 404 = o provedor não conhece a cobrança. */
export class ProviderApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
