"use server";

import { headers } from "next/headers";
import { rateLimit } from "@/lib/auth/rate-limit";
import { paymentConfig } from "@/lib/payments/config";
import { applyChargeUpdate, checkPayment, getSimulatedCharge, startPayment, type PaymentResult } from "@/lib/payments/service";

const ONE_MINUTE = 60_000;
const TEN_MINUTES = 10 * ONE_MINUTE;
const REFERENCE = /^[A-Z]{2,5}-\d{1,10}-[0-9a-f]{8}$/;

async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip")?.trim() || "sem-ip";
}

/**
 * "Pagar" na página do pedido: abre (ou reaproveita) a cobrança. Devolve o Pix (QR Code e copia e cola) ou o link
 * da página segura do provedor. `method` ("pix" ou "cartao") só vale para provedor com formas (Blu).
 */
export async function startPaymentAction(code: string, token: string, method?: string | null): Promise<PaymentResult> {
  if (!rateLimit(`pagar:${await clientIp()}`, { limit: 10, windowMs: TEN_MINUTES }).allowed) {
    return { ok: false, error: "Muitas tentativas seguidas. Aguarde alguns minutos." };
  }
  return startPayment(String(code ?? ""), String(token ?? ""), typeof method === "string" ? method : null);
}

/**
 * Situação do pagamento, consultada pela página do pedido ao abrir e enquanto o cliente paga (o servidor pergunta
 * ao provedor; o navegador nunca confirma nada). `pixShown`: `ref` do Pix que a página já mostra (o servidor só
 * reenvia o copia e cola e o QR Code quando o Pix aberto é outro).
 */
export async function checkPaymentAction(code: string, token: string, pixShown: string | null = null): Promise<PaymentResult> {
  if (!rateLimit(`conferir-pagamento:${await clientIp()}`, { limit: 40, windowMs: ONE_MINUTE }).allowed) {
    return { ok: false, error: "Muitas consultas seguidas. Aguarde um instante." };
  }
  const shown = typeof pixShown === "string" && /^[0-9a-f]{16}$/.test(pixShown) ? pixShown : null;
  return checkPayment(String(code ?? ""), String(token ?? ""), { pixShown: shown });
}

/** Botões da página simulada. Só com PAYMENT_PROVIDER=simulado, e nunca na produção. */
export async function simulatePaymentAction(reference: string, outcome: "pago" | "falhou"): Promise<{ ok: boolean; error?: string }> {
  const config = paymentConfig();
  if (config.provider !== "simulado" || !config.online) return { ok: false, error: "O modo simulado não está ligado." };
  if (!REFERENCE.test(reference) || (outcome !== "pago" && outcome !== "falhou")) return { ok: false, error: "Pedido inválido." };
  const charge = await getSimulatedCharge(reference);
  if (!charge) return { ok: false, error: "Cobrança não encontrada." };
  try {
    await applyChargeUpdate("simulado", { providerChargeId: reference, status: outcome, amountCents: charge.amountCents });
    return { ok: true };
  } catch {
    return { ok: false, error: "Não foi possível registrar o resultado." };
  }
}
