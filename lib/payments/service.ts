import "server-only";
import { randomBytes } from "node:crypto";
import { brand } from "@/config/brand";
import { siteUrl } from "@/config/site";
import { getOrderTracking } from "@/lib/orders/tracking";
import { createServiceClient } from "@/lib/supabase/service";
import { activePaymentProvider } from ".";
import type { ChargeStatus, PaymentProvider } from "./types";

/** Cobrança aberta é reaproveitada por este tempo (o cliente que volta não gera outra). */
const REUSE_MS = 24 * 60 * 60_000;

export type StartPaymentResult = { ok: true; checkoutUrl: string } | { ok: false; error: string };

const GENERIC_ERROR = "Não foi possível abrir o pagamento agora. Tente de novo em instantes ou fale com o atendimento.";

/**
 * Abre (ou reaproveita) a cobrança online de um pedido. Só com o link secreto
 * do pedido (número + token), só para pedido "recebido" e com o valor que está
 * no banco (nunca o do navegador).
 */
export async function startPayment(code: string, token: string): Promise<StartPaymentResult> {
  const provider = activePaymentProvider();
  if (!provider) return { ok: false, error: "O pagamento online ainda não está ativo. A loja envia a cobrança pelo WhatsApp." };
  const tracking = await getOrderTracking(code, token);
  if (!tracking) return { ok: false, error: "Pedido não encontrado." };
  if (tracking.status !== "recebido") return { ok: false, error: "Este pedido não está aguardando pagamento." };
  if (tracking.totalCents <= 0) return { ok: false, error: "Este pedido ainda está sem valor final. Fale com o atendimento." };

  const db = createServiceClient();
  if (!db) return { ok: false, error: GENERIC_ERROR };

  const { data: order } = await db.from("orders").select("id,code,total_cents,customer_name,customer_phone,customer_email").eq("code", tracking.code).maybeSingle();
  if (!order || order.total_cents !== tracking.totalCents) return { ok: false, error: GENERIC_ERROR };

  const { data: open } = await db
    .from("payment_charges")
    .select("checkout_url,amount_cents,created_at")
    .eq("order_id", order.id)
    .eq("provider", provider.id)
    .eq("status", "pendente")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (open?.checkout_url && open.amount_cents === order.total_cents && Date.now() - Date.parse(open.created_at) < REUSE_MS) {
    return { ok: true, checkoutUrl: open.checkout_url };
  }

  const base = siteUrl();
  const reference = `${order.code}-${randomBytes(4).toString("hex")}`;
  try {
    const charge = await provider.createCharge({
      reference,
      orderCode: order.code,
      amountCents: order.total_cents,
      description: `Pedido ${order.code} · ${brand.name}`,
      customer: { name: order.customer_name, phone: order.customer_phone, email: order.customer_email ?? null },
      returnUrl: `${base}/pedido/${encodeURIComponent(order.code)}?t=${encodeURIComponent(token)}`,
      notificationUrl: `${base}/api/pagamentos/aviso?provedor=${provider.id}`,
    });
    const { error } = await db.from("payment_charges").insert({
      order_id: order.id,
      provider: provider.id,
      provider_charge_id: charge.providerChargeId,
      amount_cents: order.total_cents,
      checkout_url: charge.checkoutUrl,
      expires_at: charge.expiresAt,
    });
    if (error) return { ok: false, error: GENERIC_ERROR };
    return { ok: true, checkoutUrl: charge.checkoutUrl };
  } catch (e) {
    console.error(`[pagamento] ${provider.id}: falha ao criar a cobrança do pedido ${order.code}.`, e instanceof Error ? e.message : e);
    return { ok: false, error: GENERIC_ERROR };
  }
}

/** Grava o resultado do provedor (o banco confere valor e cobrança e muda o pedido de forma idempotente). */
export async function applyChargeUpdate(provider: PaymentProvider["id"], update: { providerChargeId: string; status: ChargeStatus; amountCents: number | null }): Promise<string> {
  const db = createServiceClient();
  if (!db) throw new Error("Falta SUPABASE_SERVICE_ROLE_KEY.");
  const { data, error } = await db.rpc("confirm_order_payment", {
    p_provider: provider,
    p_provider_charge_id: update.providerChargeId,
    p_status: update.status,
    p_amount_cents: update.amountCents,
  });
  if (error) throw new Error(`confirm_order_payment: ${error.message}`);
  return String(data);
}

/** Cobrança do modo simulado, para a página de teste. */
export async function getSimulatedCharge(reference: string): Promise<{ orderCode: string; amountCents: number; status: string } | null> {
  const db = createServiceClient();
  if (!db) return null;
  const { data } = await db
    .from("payment_charges")
    .select("amount_cents,status,order:orders(code)")
    .eq("provider", "simulado")
    .eq("provider_charge_id", reference)
    .maybeSingle();
  if (!data) return null;
  const order = data.order as unknown as { code: string } | null;
  return { orderCode: order?.code ?? "", amountCents: data.amount_cents as number, status: data.status as string };
}
