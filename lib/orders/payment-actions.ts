"use server";

import { headers } from "next/headers";
import { rateLimit } from "@/lib/auth/rate-limit";
import { paymentConfig } from "@/lib/payments/config";
import { applyChargeUpdate, getSimulatedCharge, startPayment, type StartPaymentResult } from "@/lib/payments/service";

const TEN_MINUTES = 10 * 60_000;
const REFERENCE = /^[A-Z]{2,5}-\d{1,10}-[0-9a-f]{8}$/;

async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip")?.trim() || "sem-ip";
}

/** "Pagar agora" na página do pedido: devolve o link da página segura do provedor. */
export async function startPaymentAction(code: string, token: string): Promise<StartPaymentResult> {
  if (!rateLimit(`pagar:${await clientIp()}`, { limit: 10, windowMs: TEN_MINUTES }).allowed) {
    return { ok: false, error: "Muitas tentativas seguidas. Aguarde alguns minutos." };
  }
  return startPayment(String(code ?? ""), String(token ?? ""));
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
