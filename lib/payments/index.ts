import "server-only";
import { createBlueProvider } from "./blue";
import { paymentConfig, type Env } from "./config";
import { createMercadoPagoProvider } from "./mercadopago";
import { createSimulatedProvider } from "./simulado";
import type { PaymentProvider, PaymentProviderId } from "./types";

/**
 * Pagamento online plugável. O provedor é escolhido pela variável PAYMENT_PROVIDER (lib/payments/config.ts):
 * trocar de banco é trocar a variável e as credenciais na Vercel, sem mexer no resto do site.
 *
 * Fluxo: o cliente faz o pedido → na página do pedido, "Pagar agora" cria a cobrança no provedor
 * (lib/payments/service.ts) → o cliente paga na página segura do provedor → o aviso do provedor
 * (/api/pagamentos/aviso) é conferido e o pedido passa a "pago" (public.confirm_order_payment). O retorno do
 * navegador nunca confirma pagamento. Ver docs/PAGAMENTO.md.
 */

export { isOnlinePaymentEnabled, paymentConfig } from "./config";
export type { ChargeStatus, PaymentProvider, PaymentProviderId } from "./types";

const FACTORIES: Record<Exclude<PaymentProviderId, "manual">, () => PaymentProvider> = {
  simulado: createSimulatedProvider,
  mercadopago: () => createMercadoPagoProvider(),
  blue: createBlueProvider,
};

/** Provedor ligado agora, ou null (sem cobrança online: a loja confirma pelo painel). */
export function activePaymentProvider(env: Env = process.env): PaymentProvider | null {
  const config = paymentConfig(env);
  if (config.provider === "manual" || config.provider === "invalido" || !config.online) return null;
  return FACTORIES[config.provider]();
}
