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
 * - "blue": banco Blue. Falta a documentação da API (lib/payments/blue.ts).
 */

export const PROVIDER_ENV: Record<Exclude<PaymentProviderId, "manual">, { required: string[]; optional: string[] }> = {
  simulado: { required: [], optional: [] },
  mercadopago: { required: ["MERCADOPAGO_ACCESS_TOKEN", "MERCADOPAGO_WEBHOOK_SECRET"], optional: [] },
  blue: { required: ["PAYMENT_BLUE_API_KEY", "PAYMENT_WEBHOOK_SECRET"], optional: ["PAYMENT_BLUE_API_URL"] },
};

/** Precisa também da chave de serviço do Supabase: só o servidor grava cobranças e confirma pagamento. */
export const SHARED_REQUIRED_ENV = ["SUPABASE_SERVICE_ROLE_KEY"];

export type PaymentConfig =
  | { provider: "manual"; online: false; missing: [] }
  /** PAYMENT_PROVIDER com um nome que não existe: nada liga, e o motivo aparece em log e no painel. */
  | { provider: "invalido"; online: false; missing: []; blockedReason: string }
  | { provider: Exclude<PaymentProviderId, "manual">; online: boolean; missing: string[]; blockedReason?: string };

const KNOWN = ["manual", "simulado", "mercadopago", "blue"] as const;

export function paymentConfig(env: Env = process.env): PaymentConfig {
  const raw = env.PAYMENT_PROVIDER?.trim().toLowerCase() || "manual";
  const id = (KNOWN as readonly string[]).includes(raw) ? (raw as PaymentProviderId) : null;
  if (id === null) {
    return { provider: "invalido", online: false, missing: [], blockedReason: `PAYMENT_PROVIDER="${raw}" não existe. Use: ${KNOWN.join(", ")}.` };
  }
  if (id === "manual") return { provider: "manual", online: false, missing: [] };

  const missing = [...SHARED_REQUIRED_ENV, ...PROVIDER_ENV[id].required].filter((name) => !env[name]?.trim());
  if (id === "simulado" && (env.VERCEL_ENV || env.NEXT_PUBLIC_VERCEL_ENV || "").trim() === "production") {
    return { provider: id, online: false, missing, blockedReason: "O modo simulado não liga na produção." };
  }
  if (id === "blue") {
    return { provider: id, online: false, missing, blockedReason: "O Blue ainda não tem integração: falta a documentação da API (lib/payments/blue.ts)." };
  }
  return { provider: id, online: missing.length === 0, missing };
}

/** O site cobra online agora? */
export function isOnlinePaymentEnabled(env: Env = process.env): boolean {
  return paymentConfig(env).online;
}
