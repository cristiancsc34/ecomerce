import "server-only";
import { createBluProvider } from "./blu";
import { paymentConfig, type Env } from "./config";
import { createMercadoPagoProvider } from "./mercadopago";
import { createSimulatedProvider } from "./simulado";
import type { OnlineMethod, PaymentProvider, PaymentProviderId } from "./types";

/**
 * Pagamento online plugável. O provedor é escolhido pela variável PAYMENT_PROVIDER (lib/payments/config.ts):
 * trocar de banco é trocar a variável e as credenciais na Vercel, sem mexer no resto do site.
 *
 * Fluxo: o cliente faz o pedido → na página do pedido, "Pagar agora" cria a cobrança no provedor
 * (lib/payments/service.ts) → o cliente paga na página segura do provedor (ou, no Pix da Blu, pelo QR Code na
 * própria página do pedido) → o aviso do provedor (/api/pagamentos/aviso) ou a consulta à API do provedor é
 * conferida e o pedido passa a "pago" (public.confirm_order_payment). O navegador nunca confirma pagamento: no
 * máximo pede ao servidor que consulte o provedor. Ver docs/PAGAMENTO.md.
 */

export { isOnlinePaymentEnabled, paymentConfig } from "./config";
export type { ChargeStatus, OnlineMethod, PaymentProvider, PaymentProviderId } from "./types";

const FACTORIES: Record<Exclude<PaymentProviderId, "manual">, () => PaymentProvider> = {
  simulado: createSimulatedProvider,
  mercadopago: () => createMercadoPagoProvider(),
  blu: () => createBluProvider(),
};

/** Motivos de bloqueio já registrados no log (um aviso por motivo, não um por página aberta). */
const loggedBlocks = new Set<string>();

/** Provedor ligado agora, ou null (sem cobrança online: a loja confirma pelo painel). */
export function activePaymentProvider(env: Env = process.env): PaymentProvider | null {
  const config = paymentConfig(env);
  if (config.provider !== "manual" && config.blockedReason) {
    // Configurado mas travado (ex.: homologação na produção): a loja segue no manual e o motivo fica no log da
    // Vercel. Só nomes de variáveis, nunca valores.
    const key = `${config.provider}:${config.blockedReason}`;
    if (!loggedBlocks.has(key)) {
      loggedBlocks.add(key);
      console.error(`[pagamento] ${config.provider} desligado: ${config.blockedReason}`);
    }
  }
  if (config.provider === "manual" || config.provider === "invalido" || !config.online) return null;
  return FACTORIES[config.provider]();
}

/** O que a página do pedido precisa saber do provedor ligado (formas e parcelas), ou null sem cobrança online. */
export type OnlinePaymentOptions = { methods: OnlineMethod[] | null; maxInstallments: number | null };

export function onlinePaymentOptions(env: Env = process.env): OnlinePaymentOptions | null {
  try {
    const provider = activePaymentProvider(env);
    if (!provider) return null;
    return { methods: provider.methods?.length ? [...provider.methods] : null, maxInstallments: provider.maxInstallments ?? null };
  } catch {
    return null;
  }
}
