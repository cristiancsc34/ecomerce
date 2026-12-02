import { createHmac, timingSafeEqual } from "node:crypto";
import { PaymentConfigError, WebhookAuthError, type ChargeStatus, type PaymentProvider } from "./types";

/**
 * Mercado Pago, Checkout Pro: o cliente paga na página do Mercado Pago (Pix,
 * cartão com parcelamento ou boleto, conforme a conta). O resultado chega pelo
 * aviso (webhook), conferido pela assinatura `x-signature` e confirmado com uma
 * consulta à API do Mercado Pago (o valor e a situação vêm de lá, não do aviso).
 *
 * Credenciais (Mercado Pago → Suas integrações → a aplicação da loja):
 * - MERCADOPAGO_ACCESS_TOKEN: "Access Token" de produção (APP_USR-...). Para testar, o de teste (TEST-...).
 * - MERCADOPAGO_WEBHOOK_SECRET: "Assinatura secreta" em Webhooks, com o evento "Pagamentos" marcado e a URL
 *   https://SEU-SITE/api/pagamentos/aviso?provedor=mercadopago
 *
 * Antes de ligar em produção: fazer uma compra com as credenciais de teste na prévia (docs/PAGAMENTO.md).
 */

const API = "https://api.mercadopago.com";
const TIMEOUT_MS = 10_000;

type Env = Record<string, string | undefined>;
type Fetch = typeof fetch;

function token(env: Env): string {
  const value = env.MERCADOPAGO_ACCESS_TOKEN?.trim();
  if (!value) throw new PaymentConfigError("Falta MERCADOPAGO_ACCESS_TOKEN.");
  return value;
}

/** Situação do pagamento no Mercado Pago → situação da cobrança no nosso banco. */
export function mercadoPagoStatus(status: string): ChargeStatus {
  switch (status) {
    case "approved":
      return "pago";
    case "rejected":
    case "cancelled":
      return "falhou";
    case "refunded":
    case "charged_back":
      return "estornado";
    default:
      // pending, in_process, authorized, in_mediation
      return "pendente";
  }
}

/**
 * Confere a assinatura do aviso (documentação do Mercado Pago, "Validar origem da notificação"):
 * HMAC-SHA256 de `id:{data.id};request-id:{x-request-id};ts:{ts};` com a assinatura secreta.
 */
export function verifyMercadoPagoSignature(input: { headers: Headers; url: URL; secret: string }): boolean {
  const signature = input.headers.get("x-signature") ?? "";
  const requestId = input.headers.get("x-request-id") ?? "";
  const parts = Object.fromEntries(
    signature.split(",").map((p) => {
      const [k, ...v] = p.split("=");
      return [k?.trim(), v.join("=").trim()];
    }),
  );
  const ts = parts.ts;
  const v1 = parts.v1;
  if (!ts || !v1) return false;
  const rawId = input.url.searchParams.get("data.id") ?? "";
  const dataId = /^[a-z0-9]+$/i.test(rawId) ? rawId.toLowerCase() : rawId;
  let manifest = "";
  if (dataId) manifest += `id:${dataId};`;
  if (requestId) manifest += `request-id:${requestId};`;
  manifest += `ts:${ts};`;
  const expected = createHmac("sha256", input.secret).update(manifest).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(v1);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function createMercadoPagoProvider(env: Env = process.env, fetchImpl: Fetch = fetch): PaymentProvider {
  return {
    id: "mercadopago",
    label: "Mercado Pago",

    async createCharge(input) {
      const accessToken = token(env);
      const res = await fetchImpl(`${API}/checkout/preferences`, {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          items: [{ id: input.orderCode, title: input.description, quantity: 1, currency_id: "BRL", unit_price: input.amountCents / 100 }],
          payer: { name: input.customer.name, ...(input.customer.email ? { email: input.customer.email } : {}) },
          external_reference: input.reference,
          back_urls: { success: input.returnUrl, pending: input.returnUrl, failure: input.returnUrl },
          auto_return: "approved",
          notification_url: input.notificationUrl,
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: "no-store",
      });
      const body = (await res.json().catch(() => null)) as { id?: string; init_point?: string; sandbox_init_point?: string } | null;
      if (!res.ok || !body?.id) throw new Error(`Mercado Pago recusou a cobrança (HTTP ${res.status}).`);
      // Credencial de teste abre a página de testes do Mercado Pago.
      const url = accessToken.startsWith("TEST-") ? (body.sandbox_init_point ?? body.init_point) : body.init_point;
      if (!url || !url.startsWith("https://")) throw new Error("Mercado Pago não devolveu o link de pagamento.");
      return { providerChargeId: input.reference, checkoutUrl: url, expiresAt: null };
    },

    async parseWebhook({ rawBody, headers, url }) {
      const secret = env.MERCADOPAGO_WEBHOOK_SECRET?.trim();
      if (!secret) throw new PaymentConfigError("Falta MERCADOPAGO_WEBHOOK_SECRET.");
      if (!verifyMercadoPagoSignature({ headers, url, secret })) throw new WebhookAuthError("Assinatura do Mercado Pago não confere.");

      let body: { type?: string; data?: { id?: string | number } } = {};
      try {
        body = rawBody ? JSON.parse(rawBody) : {};
      } catch {
        body = {};
      }
      const type = url.searchParams.get("type") ?? body.type ?? url.searchParams.get("topic");
      if (type !== "payment") return null;
      const paymentId = url.searchParams.get("data.id") ?? String(body.data?.id ?? "");
      if (!/^\d{1,30}$/.test(paymentId)) return null;

      // A verdade vem da API: situação, valor e a nossa referência.
      const res = await fetchImpl(`${API}/v1/payments/${paymentId}`, {
        headers: { Authorization: `Bearer ${token(env)}` },
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: "no-store",
      });
      const payment = (await res.json().catch(() => null)) as { status?: string; external_reference?: string; transaction_amount?: number } | null;
      if (!res.ok || !payment?.status || !payment.external_reference) throw new Error(`Não foi possível consultar o pagamento (HTTP ${res.status}).`);
      return {
        providerChargeId: payment.external_reference,
        status: mercadoPagoStatus(payment.status),
        amountCents: typeof payment.transaction_amount === "number" ? Math.round(payment.transaction_amount * 100) : null,
      };
    },
  };
}
