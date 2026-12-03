import { BLU_OPTIONAL_ENV, BLU_REQUIRED_ENV, readBluSettings } from "./blu-config";
import type { PaymentProviderId } from "./types";

export type Env = Record<string, string | undefined>;

/**
 * Qual provedor está ligado e o que falta configurar. Só lê variáveis de
 * ambiente (nenhum valor aparece em mensagem: só o NOME do que falta).
 *
 * PAYMENT_PROVIDER:
 * - vazio ou "manual": sem cobrança online (a loja envia a cobrança e confirma no painel). É o padrão.
 * - "simulado": página de pagamento de mentira para testar o fluxo inteiro. Nunca liga na produção da Vercel.
 * - "mercadopago": Checkout Pro do Mercado Pago (Pix, cartão e boleto na página do Mercado Pago).
 * - "blu": banco Blu (Pix com QR Code na página do pedido e cartão no link de pagamento da Blu). "blue" também vale.
 */

export const PROVIDER_ENV: Record<Exclude<PaymentProviderId, "manual">, { required: string[]; optional: string[] }> = {
  simulado: { required: [], optional: [] },
  mercadopago: { required: ["MERCADOPAGO_ACCESS_TOKEN", "MERCADOPAGO_WEBHOOK_SECRET"], optional: [] },
  blu: { required: BLU_REQUIRED_ENV, optional: BLU_OPTIONAL_ENV },
};

/** Precisa também da chave de serviço do Supabase: só o servidor grava cobranças e confirma pagamento. */
export const SHARED_REQUIRED_ENV = ["SUPABASE_SERVICE_ROLE_KEY"];

export type PaymentConfig =
  | { provider: "manual"; online: false; missing: [] }
  /** PAYMENT_PROVIDER com um nome que não existe: nada liga, e o motivo vai para o log (lib/payments/index.ts). */
  | { provider: "invalido"; online: false; missing: []; blockedReason: string }
  | { provider: Exclude<PaymentProviderId, "manual">; online: boolean; missing: string[]; blockedReason?: string };

const KNOWN = ["manual", "simulado", "mercadopago", "blu"] as const;
/** Grafias antigas ou comuns que levam ao mesmo provedor. */
const ALIASES: Record<string, PaymentProviderId> = { blue: "blu" };

export function paymentConfig(env: Env = process.env): PaymentConfig {
  const typed = env.PAYMENT_PROVIDER?.trim().toLowerCase() || "manual";
  const raw = ALIASES[typed] ?? typed;
  const id = (KNOWN as readonly string[]).includes(raw) ? (raw as PaymentProviderId) : null;
  if (id === null) {
    return { provider: "invalido", online: false, missing: [], blockedReason: `PAYMENT_PROVIDER="${raw}" não existe. Use: ${KNOWN.join(", ")}.` };
  }
  if (id === "manual") return { provider: "manual", online: false, missing: [] };

  const missing = [...SHARED_REQUIRED_ENV, ...PROVIDER_ENV[id].required].filter((name) => !env[name]?.trim());
  if (id === "simulado" && (env.VERCEL_ENV || env.NEXT_PUBLIC_VERCEL_ENV || "").trim() === "production") {
    return { provider: id, online: false, missing, blockedReason: "O modo simulado não liga na produção." };
  }
  if (id === "blu" && missing.length === 0) {
    const blu = readBluSettings(env);
    if (!blu.ok) return { provider: id, online: false, missing, blockedReason: blu.reason };
  }
  return { provider: id, online: missing.length === 0, missing };
}

/** O site cobra online agora? */
export function isOnlinePaymentEnabled(env: Env = process.env): boolean {
  return paymentConfig(env).online;
}
