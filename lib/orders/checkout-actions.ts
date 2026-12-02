"use server";

import { headers } from "next/headers";
import { catalogSource, isSupabaseConfigured } from "@/config/site";
import { friendlyDbError } from "@/lib/admin/errors";
import type { ActionResult } from "@/lib/admin/types";
import { rateLimit } from "@/lib/auth/rate-limit";
import { kickOrderNotifications } from "@/lib/notifications/order-dispatch";
import { carrierOptionsFor, confirmCarrierQuote } from "@/lib/shipping/carrier";
import { checkCoverage, COVERAGE_MESSAGES, type Coverage } from "@/lib/shipping/coverage";
import { lookupCep } from "@/lib/shipping/viacep";
import { shippingOptionsForCep } from "@/lib/shipping/quote";
import type { ShippingOption } from "@/lib/shipping/types";
import { createPublicSupabaseClient } from "@/lib/supabase/public";
import { z } from "zod";
import { checkoutInputSchema, checkoutItemSchema, checkoutToRpc, CHECKOUT_MAX_ITEMS, type CheckoutInput } from "@/lib/validation/checkout";

/**
 * Checkout do site. O cliente escolhe a forma de entrega (frete pelo CEP) e a de pagamento (Pix, cartão ou boleto);
 * o pedido entra como "recebido". Enquanto o pagamento online (banco Blue) não estiver ligado, a loja envia a
 * cobrança e confirma o pagamento pelo painel. Preço, frete e totais são calculados no banco (public.place_site_order).
 */

const TEN_MINUTES = 10 * 60_000;
const TOKEN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CODE = /^[A-Z]{2,5}-\d{1,10}$/;

async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip")?.trim() || "sem-ip";
}

function fieldErrors(issues: { path: PropertyKey[]; message: string }[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of issues) {
    const key = issue.path.map(String).join(".");
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}

/** Mensagem que bloqueia a compra para o CEP, ou null quando a entrega é possível. */
function coverageError(coverage: Coverage): string | null {
  if (coverage.status === "fora") return COVERAGE_MESSAGES.fora(coverage);
  if (coverage.status === "cep_invalido") return COVERAGE_MESSAGES.cep_invalido;
  if (coverage.status === "erro") return COVERAGE_MESSAGES.erro;
  return null;
}

/** O que a tela recebe sobre a área atendida. */
export type PublicCoverage = { status: "livre" | "atendido" | "fora"; cidade?: string; uf?: string; message?: string };

/** Fecha o pedido feito no site e devolve o número e o link secreto de acompanhamento. */
export async function placeOrderAction(input: CheckoutInput): Promise<ActionResult<{ code: string; token: string }>> {
  const parsed = checkoutInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Revise os campos destacados.", fieldErrors: fieldErrors(parsed.error.issues) };
  }
  // Mesma regra da página /finalizar: precisa do banco e do catálogo real (não o de demonstração).
  if (!isSupabaseConfigured() || catalogSource() !== "supabase") {
    return { ok: false, error: "A compra pelo site ainda não está ativa. Fale com o atendimento." };
  }
  const limited = rateLimit(`checkout:${await clientIp()}`, { limit: 5, windowMs: TEN_MINUTES });
  if (!limited.allowed) {
    return { ok: false, error: "Muitos pedidos seguidos. Aguarde alguns minutos ou fale com o atendimento." };
  }
  const order = parsed.data;
  // Cidades atendidas (issue #28): fora da lista, a entrega não é feita. A cidade vem do CEP, conferida aqui.
  if (order.deliveryMethod !== "retirada") {
    const coverage = await checkCoverage(order.address.cep);
    const blocked = coverageError(coverage);
    if (blocked) return { ok: false, error: blocked, fieldErrors: { "address.cep": blocked } };
  }
  // Transportadora (Melhor Envio): cota de novo aqui no servidor e grava a cotação; o banco confere o valor.
  let carrierQuoteId: string | null = null;
  if (order.deliveryMethod === "entrega_propria" && order.carrierServiceId) {
    const confirmed = await confirmCarrierQuote({
      cep: order.address.cep,
      lines: order.items,
      serviceId: order.carrierServiceId,
      expectedCents: order.carrierExpectedCents ?? null,
    });
    if (!confirmed.ok) return { ok: false, error: confirmed.error, fieldErrors: { shippingOptionId: confirmed.error } };
    carrierQuoteId = confirmed.quoteId;
  }
  try {
    const payload = { ...checkoutToRpc(order), ...(carrierQuoteId ? { carrierQuoteId } : {}) };
    const { data, error } = await createPublicSupabaseClient().rpc("place_site_order", { p_data: payload });
    const result = data as { code?: unknown; token?: unknown } | null;
    if (error || !result || typeof result.code !== "string" || typeof result.token !== "string") {
      return { ok: false, error: friendlyDbError(error, "Não foi possível fazer o pedido. Tente de novo ou fale com o atendimento.") };
    }
    if (!CODE.test(result.code) || !TOKEN.test(result.token)) {
      return { ok: false, error: "Não foi possível fazer o pedido. Tente de novo ou fale com o atendimento." };
    }
    try {
      // Aviso de "Pedido recebido" em segundo plano (só se o dono ligou e há provedor); nunca atrapalha o pedido.
      kickOrderNotifications();
    } catch {
      // A rota agendada /api/avisos envia depois.
    }
    return { ok: true, data: { code: result.code, token: result.token } };
  } catch {
    return { ok: false, error: "Não foi possível fazer o pedido agora. Tente de novo ou fale com o atendimento." };
  }
}

/** Endereço pelo CEP (ViaCEP, gratuito), para o cliente no checkout. Feito no servidor, com limite por IP. */
export async function lookupCepPublicAction(
  cep: string,
): Promise<ActionResult<{ rua: string; bairro: string; cidade: string; uf: string }>> {
  const digits = String(cep ?? "").replace(/\D/g, "");
  if (digits.length !== 8) return { ok: false, error: "CEP com 8 números." };
  if (!rateLimit(`cep:${await clientIp()}`, { limit: 30, windowMs: TEN_MINUTES }).allowed) {
    return { ok: false, error: "Muitas consultas de CEP seguidas. Preencha o endereço à mão." };
  }
  try {
    const address = await lookupCep(digits);
    if (!address) return { ok: false, error: "CEP não encontrado. Preencha o endereço à mão." };
    return { ok: true, data: address };
  } catch {
    return { ok: false, error: "Não foi possível consultar o CEP agora. Preencha o endereço à mão." };
  }
}

const quoteItemsSchema = z.array(checkoutItemSchema).max(CHECKOUT_MAX_ITEMS);

/**
 * Formas de entrega que atendem o CEP (cadastradas pelo dono em Entrega e avisos) e, se ligada e com as caixas dos
 * produtos cadastradas, as cotações das transportadoras (Melhor Envio) para os itens da sacola.
 * Lista vazia = a loja ainda não definiu entrega para esse CEP: o frete fica "a combinar" (nunca inventado).
 */
export async function shippingOptionsPublicAction(
  cep: string,
  items: CheckoutInput["items"] = [],
): Promise<ActionResult<{ options: ShippingOption[]; coverage: PublicCoverage }>> {
  const digits = String(cep ?? "").replace(/\D/g, "");
  if (digits.length !== 8) return { ok: false, error: "CEP com 8 números." };
  if (!rateLimit(`frete:${await clientIp()}`, { limit: 30, windowMs: TEN_MINUTES }).allowed) {
    return { ok: false, error: "Muitas consultas de frete seguidas. Tente de novo em alguns minutos." };
  }
  const lines = quoteItemsSchema.safeParse(items);
  try {
    const coverage = await checkCoverage(digits);
    if (coverage.status === "fora") {
      // Fora das cidades atendidas: só a retirada (se a loja tiver), nada de entrega.
      const store = (await shippingOptionsForCep(digits)).filter((o) => o.method === "retirada");
      return { ok: true, data: { options: store, coverage: { status: "fora", cidade: coverage.cidade, uf: coverage.uf, message: COVERAGE_MESSAGES.fora(coverage) } } };
    }
    const blocked = coverageError(coverage);
    if (blocked) return { ok: false, error: blocked };
    const [store, carriers] = await Promise.all([
      shippingOptionsForCep(digits),
      lines.success && lines.data.length ? carrierOptionsFor(digits, lines.data) : Promise.resolve([]),
    ]);
    const publicCoverage: PublicCoverage =
      coverage.status === "atendido" ? { status: "atendido", cidade: coverage.cidade, uf: coverage.uf } : { status: "livre" };
    return { ok: true, data: { options: [...store, ...carriers], coverage: publicCoverage } };
  } catch {
    return { ok: false, error: "Não foi possível calcular o frete agora. Tente de novo." };
  }
}
