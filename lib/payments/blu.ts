import { createHash, timingSafeEqual } from "node:crypto";
import { readBluSettings, type BluSettings } from "./blu-config";
import { PaymentConfigError, ProviderApiError, WebhookAuthError, type ChargeInput, type ChargeLookup, type ChargeStatus, type PaymentProvider } from "./types";

/**
 * Blu (API B2B, https://integracao.useblu.com.br):
 * - Pix: a cobrança é criada na Blu (POST /b2b/pix/) e o cliente paga pelo QR Code ou pelo copia e cola na própria
 *   página do pedido. O código vem da consulta (GET /b2b/pix/{transaction_token}), que também diz se foi pago.
 * - Cartão: link de pagamento da Blu (POST /b2b/payment_links). O cliente digita o cartão na página segura da Blu
 *   (os dados do cartão nunca passam pelo nosso servidor) e a página do pedido descobre sozinha quando foi aprovado.
 *
 * Os avisos da Blu não têm assinatura: a URL cadastrada leva um segredo (BLU_WEBHOOK_SECRET) e o conteúdo do aviso
 * nunca é prova de pagamento. A situação e o valor vêm sempre de uma consulta à API da Blu.
 * O aviso de Pix pago não traz o nosso identificador da cobrança: o servidor consulta as cobranças Pix pendentes.
 *
 * Variáveis: lib/payments/blu-config.ts. Passo a passo e perguntas em aberto para a Blu: docs/PAGAMENTO.md.
 */

type Env = Record<string, string | undefined>;
type Fetch = typeof fetch;

const TIMEOUT_MS = 10_000;
export const BLU_PIX_PREFIX = "pix:";
export const BLU_LINK_PREFIX = "link:";

/** Erro devolvido pela API da Blu (status HTTP 0 = sem resposta). A mensagem nunca leva o token. */
export class BluApiError extends ProviderApiError {}

// ---------------------------------------------------------------------------
// Valores e datas
// ---------------------------------------------------------------------------

/** Centavos → "1234.50" (formato da Blu: texto com duas casas). Sem conta com ponto flutuante. */
export function centsToBluAmount(cents: number): string {
  if (!Number.isSafeInteger(cents) || cents <= 0) throw new Error("Valor da cobrança inválido.");
  return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;
}

/**
 * Valor da Blu em reais → centavos. Aceita "100.50", "4500.0", "1" e número. Qualquer outra coisa vira null (o banco
 * trata pagamento sem valor como divergente: nada é confirmado e a equipe é avisada).
 */
export function bluAmountToCents(value: unknown): number | null {
  let text: string;
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value < 0) return null;
    text = value.toFixed(2);
  } else if (typeof value === "string") {
    text = value.trim();
  } else {
    return null;
  }
  const m = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(text);
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? "0").padEnd(2, "0"));
}

/** Data de hoje + N dias no fuso de Brasília (AAAA-MM-DD), para o `expires_at` do Pix. */
export function pixExpirationDate(days: number, from: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(from);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return new Date(Date.UTC(get("year"), get("month") - 1, get("day") + days)).toISOString().slice(0, 10);
}

/** O Pix da Blu não pode ser pago depois da data de `expires_at`: vale até o fim desse dia (Brasília, sem horário de verão). */
export function pixExpiresAtIso(date: unknown): string | null {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  return `${date}T23:59:59-03:00`;
}

function isoOrNull(value: unknown): string | null {
  if (typeof value !== "string" || !value) return null;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
}

// ---------------------------------------------------------------------------
// Situação
// ---------------------------------------------------------------------------

type PixInbound = { data?: { attributes?: { value?: unknown; refunds?: Array<{ data?: { attributes?: { value?: unknown; status?: unknown } } }> } } };
export type BluPix = {
  transaction_token?: string;
  status?: string;
  value?: unknown;
  expires_at?: string;
  emv?: string;
  payment_inbounds?: PixInbound[];
};

/**
 * Pix da Blu → cobrança. Pago quando a Blu diz "paid" ou já há entrada de pagamento. O valor é o que entrou de
 * verdade (soma de `payment_inbounds[].data.attributes.value`); devolução confirmada do valor inteiro vira estorno.
 */
export function bluPixToLookup(providerChargeId: string, pix: BluPix): ChargeLookup {
  const status = String(pix.status ?? "").toLowerCase();
  const inbounds = Array.isArray(pix.payment_inbounds) ? pix.payment_inbounds : [];
  if (status === "paid" || inbounds.length > 0) {
    let paid: number | null = inbounds.length > 0 ? 0 : bluAmountToCents(pix.value);
    let refunded = 0;
    for (const inbound of inbounds) {
      const cents = bluAmountToCents(inbound?.data?.attributes?.value);
      if (paid !== null) paid = cents === null ? null : paid + cents;
      for (const refund of inbound?.data?.attributes?.refunds ?? []) {
        const attrs = refund?.data?.attributes;
        if (String(attrs?.status ?? "").toLowerCase() !== "confirmed") continue;
        refunded += Math.abs(bluAmountToCents(String(attrs?.value ?? "").replace(/^-/, "")) ?? 0);
      }
    }
    const result: ChargeStatus = paid !== null && paid > 0 && refunded >= paid ? "estornado" : "pago";
    return { providerChargeId, status: result, amountCents: paid };
  }
  if (status === "expired") return { providerChargeId, status: "expirado", amountCents: null };
  const copyPaste = typeof pix.emv === "string" && pix.emv.trim() ? pix.emv.trim() : null;
  return {
    providerChargeId,
    status: "pendente",
    amountCents: null,
    pix: copyPaste ? { copyPaste, expiresAt: pixExpiresAtIso(pix.expires_at) } : null,
  };
}

export type BluPaymentLink = { id?: string | number; status?: string; amount?: unknown; link_url?: string; smart_checkout_url?: string; expiration_date?: string };

/**
 * Link de pagamento da Blu → cobrança. A documentação só cita "paid" e "expired". O valor pago não aparece na
 * documentação: usa o `amount` do link (em reais). Se a Blu mandar em outra unidade, o banco marca divergente e
 * não confirma nada (pergunta em aberto em docs/PAGAMENTO.md).
 */
export function bluLinkToLookup(providerChargeId: string, link: BluPaymentLink): ChargeLookup {
  const status = String(link.status ?? "").toLowerCase();
  if (status === "paid") return { providerChargeId, status: "pago", amountCents: bluAmountToCents(link.amount) };
  if (status === "expired") return { providerChargeId, status: "expirado", amountCents: null };
  if (status === "canceled" || status === "cancelled") return { providerChargeId, status: "falhou", amountCents: null };
  return { providerChargeId, status: "pendente", amountCents: null };
}

// ---------------------------------------------------------------------------
// Cliente HTTP
// ---------------------------------------------------------------------------

/** O id vai no caminho da URL: só letras, números e hífen. */
function safeId(id: unknown): string {
  const value = String(id ?? "");
  if (!/^[A-Za-z0-9-]{1,100}$/.test(value)) throw new BluApiError(400, "Identificador da Blu inválido.");
  return value;
}

/** Mensagem de erro nos formatos da Blu ({ message }, { success:false, message } ou { errors: [...] }), curta. */
function errorMessage(body: unknown, status: number): string {
  if (body && typeof body === "object") {
    const b = body as { message?: unknown; errors?: unknown };
    if (typeof b.message === "string" && b.message) return b.message.slice(0, 200);
    if (Array.isArray(b.errors) && b.errors.length) return String(b.errors[0]).slice(0, 200);
  }
  return `HTTP ${status}`;
}

export function createBluClient(settings: BluSettings, fetchImpl: Fetch = fetch) {
  /**
   * A documentação usa "Authorization: Bearer <token>" no Pix e o token puro, com "Accept: version=1", no link de
   * pagamento. Seguimos a documentação (se o link responder 401, é a primeira coisa a confirmar com a Blu).
   */
  async function request<T>(method: "GET" | "POST", path: string, opts: { body?: unknown; link?: boolean } = {}): Promise<T> {
    const headers: Record<string, string> = {
      Accept: opts.link ? "version=1" : "application/json",
      Authorization: opts.link ? settings.token : `Bearer ${settings.token}`,
    };
    if (opts.body !== undefined) headers["Content-Type"] = "application/json";
    let res: Response;
    let text: string;
    try {
      res = await fetchImpl(`${settings.baseUrl}${path}`, {
        method,
        headers,
        body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: "no-store",
      });
      text = await res.text();
    } catch (e) {
      const reason = e instanceof Error && e.name === "TimeoutError" ? "tempo esgotado" : "sem resposta";
      throw new BluApiError(0, `Blu ${method} ${path.split("/").slice(0, 3).join("/")}: ${reason}.`);
    }
    let body: unknown = null;
    if (text) {
      try {
        body = JSON.parse(text);
      } catch {
        body = null;
      }
    }
    if (!res.ok) throw new BluApiError(res.status, `Blu ${method} ${path.split("/").slice(0, 3).join("/")}: ${errorMessage(body, res.status)} (HTTP ${res.status}).`);
    if (!body || typeof body !== "object") throw new BluApiError(res.status, `Blu ${method}: resposta sem JSON.`);
    return body as T;
  }

  return {
    createPix: (body: { value: string; expires_at: string; description: string; description_internal: string }) =>
      request<{ transaction_token?: string }>("POST", "/b2b/pix/", { body }),
    getPix: (transactionToken: string) => request<BluPix>("GET", `/b2b/pix/${safeId(transactionToken)}`),
    createPaymentLink: (body: Record<string, unknown>) =>
      request<BluPaymentLink & { errors?: unknown[] }>("POST", "/b2b/payment_links", { body, link: true }),
    getPaymentLink: (id: string) => request<BluPaymentLink>("GET", `/b2b/payment_links/${safeId(id)}`, { link: true }),
  };
}

// ---------------------------------------------------------------------------
// Aviso (webhook)
// ---------------------------------------------------------------------------

/** Compara em tempo constante (o tamanho do segredo também não vaza: compara os hashes). */
function sameSecret(received: string, expected: string): boolean {
  const a = createHash("sha256").update(received).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b) && received.length > 0;
}

type WebhookBody = Record<string, unknown>;

/** Aviso de link de pagamento (pago ou expirado): o próprio link, com `link_url` ou os dados do pagamento. */
function isLinkWebhook(body: WebhookBody): boolean {
  return "link_url" in body || "payment_link_transaction" in body || "max_installments" in body || "last_payment_link_intent" in body;
}

/** Aviso de Pix pago: traz os dados do pagamento (e2e_id, movement_id, debt_id), mas não o nosso identificador. */
function isPixWebhook(body: WebhookBody): boolean {
  return "e2e_id" in body || "movement_id" in body || "debt_id" in body || "debit_party" in body;
}

// ---------------------------------------------------------------------------
// Provedor
// ---------------------------------------------------------------------------

function settingsOrThrow(env: Env): BluSettings {
  const result = readBluSettings(env);
  if (!result.ok) throw new PaymentConfigError(result.reason);
  return result.settings;
}

export function createBluProvider(env: Env = process.env, fetchImpl: Fetch = fetch): PaymentProvider {
  const settings = settingsOrThrow(env);
  const blu = createBluClient(settings, fetchImpl);

  async function createPixCharge(input: ChargeInput) {
    const expiresAtDate = pixExpirationDate(settings.pixValidityDays);
    const created = await blu.createPix({
      value: centsToBluAmount(input.amountCents),
      expires_at: expiresAtDate,
      description: input.description.slice(0, 140),
      description_internal: input.reference,
    });
    const token = String(created.transaction_token ?? "");
    safeId(token);
    // O copia e cola vem da consulta, não da criação.
    const lookup = bluPixToLookup(`${BLU_PIX_PREFIX}${token}`, await blu.getPix(token));
    if (lookup.status !== "pendente" || !lookup.pix) throw new BluApiError(200, "Blu não devolveu o código do Pix.");
    return { providerChargeId: lookup.providerChargeId, checkoutUrl: null, expiresAt: lookup.pix.expiresAt ?? pixExpiresAtIso(expiresAtDate), pix: lookup.pix };
  }

  async function createCardCharge(input: ChargeInput) {
    const body: Record<string, unknown> = {
      amount: centsToBluAmount(input.amountCents),
      description: input.description.slice(0, 140),
      // Cliente final pessoa física: a Blu pede o CPF na página dela (customer_cnpj só para CNPJ).
      document_type: "CPF",
      customer_cnpj: null,
      max_installment_number: String(settings.maxInstallments),
    };
    // Sem email_notification/phone_notification: o cliente já tem o link do pedido (que reabre o pagamento) e a
    // Blu recusa a cobrança inteira se não gostar do e-mail ou do telefone. Menos dados pessoais saem da loja.
    const created = await blu.createPaymentLink(body);
    const id = String(created.id ?? "");
    safeId(id);
    const url = [created.smart_checkout_url, created.link_url].find((u): u is string => typeof u === "string" && u.startsWith("https://"));
    if (!url || url.length > 1000) throw new BluApiError(200, "Blu não devolveu o link de pagamento.");
    return { providerChargeId: `${BLU_LINK_PREFIX}${id}`, checkoutUrl: url, expiresAt: isoOrNull(created.expiration_date) };
  }

  async function checkStatus(providerChargeId: string): Promise<ChargeLookup> {
    if (providerChargeId.startsWith(BLU_PIX_PREFIX)) {
      const token = providerChargeId.slice(BLU_PIX_PREFIX.length);
      return bluPixToLookup(providerChargeId, await blu.getPix(token));
    }
    if (providerChargeId.startsWith(BLU_LINK_PREFIX)) {
      const id = providerChargeId.slice(BLU_LINK_PREFIX.length);
      return bluLinkToLookup(providerChargeId, await blu.getPaymentLink(id));
    }
    throw new BluApiError(400, "Cobrança da Blu desconhecida.");
  }

  return {
    id: "blu",
    label: "Blu",
    methods: ["pix", "cartao"],
    maxInstallments: settings.maxInstallments,

    async createCharge(input) {
      if (input.method === "pix") return createPixCharge(input);
      if (input.method === "cartao") return createCardCharge(input);
      throw new PaymentConfigError("Escolha Pix ou cartão.");
    },

    checkStatus,

    methodOf(providerChargeId) {
      if (providerChargeId.startsWith(BLU_PIX_PREFIX)) return "pix";
      if (providerChargeId.startsWith(BLU_LINK_PREFIX)) return "cartao";
      return null;
    },

    chargeIdPrefix(method) {
      return method === "pix" ? BLU_PIX_PREFIX : BLU_LINK_PREFIX;
    },

    async parseWebhook({ rawBody, headers, url }) {
      const received = url.searchParams.get("segredo") ?? headers.get("x-webhook-secret") ?? "";
      if (!sameSecret(received, settings.webhookSecret)) throw new WebhookAuthError("Segredo do aviso da Blu não confere.");

      let body: WebhookBody = {};
      try {
        const parsed: unknown = rawBody ? JSON.parse(rawBody) : {};
        body = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as WebhookBody) : {};
      } catch {
        body = {};
      }

      if (isLinkWebhook(body)) {
        const id = String(body.id ?? "");
        if (!/^[A-Za-z0-9-]{1,100}$/.test(id)) return null;
        try {
          // A verdade vem da consulta (situação e valor), nunca do aviso.
          return await checkStatus(`${BLU_LINK_PREFIX}${id}`);
        } catch (e) {
          // Link que não existe (ou de outra loja com o mesmo token): nada a fazer, e a Blu não precisa reenviar.
          if (e instanceof BluApiError && e.status === 404) return null;
          throw e;
        }
      }
      // Pix pago: o aviso não diz qual cobrança foi. O servidor consulta na Blu as cobranças Pix pendentes (primeiro
      // as do mesmo valor). O valor do aviso só escolhe a ordem da consulta: a confirmação vem da consulta.
      if (isPixWebhook(body)) return { reconcile: true, method: "pix", amountCents: bluAmountToCents(body.value) };
      // Aviso de teste ({"status":"success"}) ou outro assunto.
      return null;
    },
  };
}
