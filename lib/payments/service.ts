import "server-only";
import { randomBytes } from "node:crypto";
import QRCode from "qrcode";
import { brand } from "@/config/brand";
import { siteUrl } from "@/config/site";
import { getOrderTracking } from "@/lib/orders/tracking";
import type { OrderStatus } from "@/lib/orders/status";
import { createServiceClient } from "@/lib/supabase/service";
import { activePaymentProvider } from ".";
import type { ChargeLookup, ChargeStatus, OnlineMethod, PaymentProvider, PixCharge } from "./types";

/** Cobrança aberta de provedor sem consulta (Mercado Pago, simulado) é reaproveitada por este tempo. */
const REUSE_MS = 24 * 60 * 60_000;
/** Quantas cobranças pendentes do mesmo pedido são consultadas de cada vez (o cliente pode ter aberto Pix e cartão). */
const PENDING_PER_ORDER = 5;

/** Etapas em que o pedido já foi pago. */
const PAID_ORDER_STATUSES: ReadonlySet<OrderStatus> = new Set(["pago", "em_preparacao", "enviado", "saiu_para_entrega", "entregue"]);

const GENERIC_ERROR = "Não foi possível abrir o pagamento agora. Tente de novo em instantes ou fale com o atendimento.";
const CHECK_ERROR = "Não foi possível consultar o pagamento agora.";

/** Pix para mostrar na página do pedido. O QR Code é gerado aqui, a partir do copia e cola da Blu. */
export type PixView = { copyPaste: string; qrCodeSrc: string | null; expiresAt: string | null };

/** Cobrança aberta, do jeito que a página do pedido precisa. */
export type OpenCharge = {
  method: OnlineMethod | null;
  /** Página segura do provedor (cartão da Blu, Mercado Pago, simulado). */
  checkoutUrl: string | null;
  /**
   * true: o provedor devolve o cliente para a página do pedido (abre na mesma aba). false: a página do provedor
   * abre em outra aba e a página do pedido acompanha o pagamento sozinha.
   */
  sameTab: boolean;
  pix: PixView | null;
  expiresAt: string | null;
  /** A consulta ao provedor falhou agora: a página tenta de novo. */
  unverified?: boolean;
};

export type PaymentState =
  /** Sem cobrança online (provedor desligado ou pedido sem valor). */
  | { state: "indisponivel" }
  /** Nada aberto: o cliente escolhe como pagar. `last` diz se a última tentativa venceu ou foi recusada. */
  | { state: "nenhuma"; last?: { status: "expirado" | "falhou"; method: OnlineMethod | null } }
  | { state: "pendente"; charge: OpenCharge }
  | { state: "pago" }
  /** Valor pago diferente do pedido ou estorno: a equipe confere e fala com o cliente. */
  | { state: "em_analise" }
  /** Pedido cancelado ou em devolução: não aceita pagamento. */
  | { state: "encerrado" };

export type PaymentResult = { ok: true; payment: PaymentState } | { ok: false; error: string };

type Db = NonNullable<ReturnType<typeof createServiceClient>>;
type ChargeRow = {
  provider_charge_id: string;
  status: string;
  amount_cents: number;
  checkout_url: string | null;
  expires_at: string | null;
  created_at: string;
};
const CHARGE_COLUMNS = "provider_charge_id,status,amount_cents,checkout_url,expires_at,created_at";

type OrderRow = { id: string; code: string; total_cents: number; customer_name: string; customer_phone: string; customer_email: string | null };

async function pixView(pix: PixCharge): Promise<PixView> {
  let qrCodeSrc: string | null = null;
  try {
    const svg = await QRCode.toString(pix.copyPaste, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
    qrCodeSrc = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
  } catch {
    // Sem QR Code, o copia e cola continua funcionando.
  }
  return { copyPaste: pix.copyPaste, qrCodeSrc, expiresAt: pix.expiresAt };
}

async function openCharge(
  provider: PaymentProvider,
  charge: { providerChargeId: string; checkoutUrl: string | null; expiresAt: string | null; pix?: PixCharge | null },
  opts: { includePix: boolean; unverified?: boolean },
): Promise<OpenCharge> {
  return {
    method: provider.methodOf?.(charge.providerChargeId) ?? null,
    checkoutUrl: charge.checkoutUrl,
    sameTab: !provider.methods?.length,
    pix: opts.includePix && charge.pix ? await pixView(charge.pix) : null,
    expiresAt: charge.pix?.expiresAt ?? charge.expiresAt,
    ...(opts.unverified ? { unverified: true } : {}),
  };
}

/** Resultado de public.confirm_order_payment → o que a página mostra. */
function stateFromResult(result: string, status: ChargeStatus): "pago" | "em_analise" | "fechada" {
  if (result === "confirmado" || result === "ja_pago") return "pago";
  if (result === "divergente" || result === "estorno_apos_pago" || status === "estornado") return "em_analise";
  return "fechada";
}

type Loaded = { kind: "ok"; provider: PaymentProvider; db: Db; order: OrderRow } | { kind: "done"; result: PaymentResult };

/** Confere o link secreto do pedido e carrega o pedido (valor do banco, nunca do navegador). */
async function loadOrder(code: string, token: string, errorText: string): Promise<Loaded> {
  const provider = activePaymentProvider();
  if (!provider) return { kind: "done", result: { ok: true, payment: { state: "indisponivel" } } };
  const tracking = await getOrderTracking(code, token);
  if (!tracking) return { kind: "done", result: { ok: false, error: "Pedido não encontrado." } };
  if (PAID_ORDER_STATUSES.has(tracking.status)) return { kind: "done", result: { ok: true, payment: { state: "pago" } } };
  if (tracking.status !== "recebido") return { kind: "done", result: { ok: true, payment: { state: "encerrado" } } };
  if (tracking.totalCents <= 0) return { kind: "done", result: { ok: true, payment: { state: "indisponivel" } } };

  const db = createServiceClient();
  if (!db) return { kind: "done", result: { ok: false, error: errorText } };
  const { data: order } = await db
    .from("orders")
    .select("id,code,total_cents,customer_name,customer_phone,customer_email")
    .eq("code", tracking.code)
    .maybeSingle();
  if (!order || order.total_cents !== tracking.totalCents) return { kind: "done", result: { ok: false, error: errorText } };
  return { kind: "ok", provider, db, order: order as OrderRow };
}

async function pendingCharges(db: Db, provider: PaymentProvider, orderId: string): Promise<ChargeRow[]> {
  const { data } = await db
    .from("payment_charges")
    .select(CHARGE_COLUMNS)
    .eq("order_id", orderId)
    .eq("provider", provider.id)
    .eq("status", "pendente")
    .order("created_at", { ascending: false })
    .limit(PENDING_PER_ORDER);
  return (data ?? []) as ChargeRow[];
}

/** Consulta o provedor e, se a situação mudou, grava (o banco confere valor e cobrança). */
async function refreshCharge(provider: PaymentProvider, row: ChargeRow): Promise<{ lookup: ChargeLookup; outcome: "pendente" | "pago" | "em_analise" | "fechada" }> {
  const lookup = await provider.checkStatus!(row.provider_charge_id);
  if (lookup.providerChargeId !== row.provider_charge_id) throw new Error("O provedor devolveu outra cobrança.");
  if (lookup.status === "pendente") return { lookup, outcome: "pendente" };
  const result = await applyChargeUpdate(provider.id, lookup);
  return { lookup, outcome: stateFromResult(result, lookup.status) };
}

/**
 * Abre (ou reaproveita) a cobrança online de um pedido. Só com o link secreto do pedido (número + token), só para
 * pedido "recebido" e com o valor que está no banco (nunca o do navegador). `method` só vale para provedor com
 * formas (Blu: "pix" ou "cartao").
 */
export async function startPayment(code: string, token: string, method?: string | null): Promise<PaymentResult> {
  const preview = activePaymentProvider();
  if (!preview) return { ok: false, error: "O pagamento online ainda não está ativo. A loja envia a cobrança pelo WhatsApp." };
  let chosen: OnlineMethod | null = null;
  if (preview.methods?.length) {
    if (!preview.methods.includes(method as OnlineMethod)) return { ok: false, error: "Escolha como quer pagar." };
    chosen = method as OnlineMethod;
  }

  const loaded = await loadOrder(code, token, GENERIC_ERROR);
  if (loaded.kind === "done") {
    const r = loaded.result;
    if (r.ok && r.payment.state === "encerrado") return { ok: false, error: "Este pedido não está aguardando pagamento." };
    if (r.ok && r.payment.state === "indisponivel") return { ok: false, error: "Este pedido ainda está sem valor final. Fale com o atendimento." };
    return r;
  }
  const { provider, db, order } = loaded;

  // Antes de abrir outra cobrança: confere as abertas no provedor (o cliente pode ter pago o Pix e depois escolhido
  // cartão) e reaproveita a da mesma forma e do mesmo valor (o cliente que volta não gera outra).
  let reuse: { row: ChargeRow; pix: PixCharge | null } | null = null;
  for (const row of await pendingCharges(db, provider, order.id)) {
    const sameAmount = row.amount_cents === order.total_cents;
    const sameMethod = !chosen || provider.methodOf?.(row.provider_charge_id) === chosen;
    if (provider.checkStatus) {
      let refreshed: Awaited<ReturnType<typeof refreshCharge>>;
      try {
        refreshed = await refreshCharge(provider, row);
      } catch (e) {
        console.error(`[pagamento] ${provider.id}: falha ao consultar a cobrança do pedido ${order.code}.`, e instanceof Error ? e.message : e);
        continue;
      }
      if (refreshed.outcome === "pago") return { ok: true, payment: { state: "pago" } };
      if (refreshed.outcome === "em_analise") return { ok: true, payment: { state: "em_analise" } };
      const usable = refreshed.outcome === "pendente" && (chosen !== "pix" || Boolean(refreshed.lookup.pix));
      if (!reuse && usable && sameAmount && sameMethod) reuse = { row, pix: refreshed.lookup.pix ?? null };
      continue;
    }
    if (!reuse && sameAmount && row.checkout_url && Date.now() - Date.parse(row.created_at) < REUSE_MS) reuse = { row, pix: null };
  }
  if (reuse) {
    const { row, pix } = reuse;
    const charge = await openCharge(provider, { providerChargeId: row.provider_charge_id, checkoutUrl: row.checkout_url, expiresAt: row.expires_at, pix }, { includePix: true });
    return { ok: true, payment: { state: "pendente", charge } };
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
      method: chosen,
    });
    if (!charge.checkoutUrl && !charge.pix) throw new Error("O provedor não devolveu como pagar.");
    const { error } = await db.from("payment_charges").insert({
      order_id: order.id,
      provider: provider.id,
      provider_charge_id: charge.providerChargeId,
      amount_cents: order.total_cents,
      checkout_url: charge.checkoutUrl,
      expires_at: charge.expiresAt,
    });
    if (error) {
      // Sem registro, a cobrança não é mostrada ao cliente: ninguém paga uma cobrança que o site não acompanha.
      console.error(`[pagamento] ${provider.id}: cobrança do pedido ${order.code} criada mas não gravada.`, error.message);
      return { ok: false, error: GENERIC_ERROR };
    }
    return { ok: true, payment: { state: "pendente", charge: await openCharge(provider, charge, { includePix: true }) } };
  } catch (e) {
    console.error(`[pagamento] ${provider.id}: falha ao criar a cobrança do pedido ${order.code}.`, e instanceof Error ? e.message : e);
    return { ok: false, error: GENERIC_ERROR };
  }
}

/**
 * Situação do pagamento de um pedido, para a página do pedido (ao abrir e enquanto o cliente paga). Com provedor
 * que tem consulta (Blu), pergunta ao provedor e grava o que mudou: o pedido passa a "pago" mesmo se o aviso
 * atrasar. `includePix` devolve o QR Code do Pix aberto (só quando a página ainda não tem).
 */
export async function checkPayment(code: string, token: string, opts: { includePix?: boolean } = {}): Promise<PaymentResult> {
  const loaded = await loadOrder(code, token, CHECK_ERROR);
  if (loaded.kind === "done") return loaded.result;
  const { provider, db, order } = loaded;

  const { data } = await db
    .from("payment_charges")
    .select(CHARGE_COLUMNS)
    .eq("order_id", order.id)
    .eq("provider", provider.id)
    .order("created_at", { ascending: false })
    .limit(PENDING_PER_ORDER);
  const rows = (data ?? []) as ChargeRow[];
  if (rows.length === 0) return { ok: true, payment: { state: "nenhuma" } };

  const status = new Map(rows.map((r) => [r.provider_charge_id, r.status]));
  let current: { row: ChargeRow; lookup: ChargeLookup | null } | null = null;
  let review = false;

  for (const row of rows.filter((r) => r.status === "pendente")) {
    if (!provider.checkStatus) {
      if (!current && row.amount_cents === order.total_cents && row.checkout_url && Date.now() - Date.parse(row.created_at) < REUSE_MS) {
        current = { row, lookup: null };
      }
      continue;
    }
    try {
      const { lookup, outcome } = await refreshCharge(provider, row);
      if (outcome === "pago") return { ok: true, payment: { state: "pago" } };
      if (outcome === "em_analise") review = true;
      status.set(row.provider_charge_id, lookup.status);
      if (outcome === "pendente" && !current && row.amount_cents === order.total_cents) current = { row, lookup };
    } catch (e) {
      console.error(`[pagamento] ${provider.id}: falha ao consultar a cobrança do pedido ${order.code}.`, e instanceof Error ? e.message : e);
      if (!current && row.amount_cents === order.total_cents) current = { row, lookup: null };
    }
  }

  if (current) {
    const { row, lookup } = current;
    const charge = await openCharge(
      provider,
      { providerChargeId: row.provider_charge_id, checkoutUrl: row.checkout_url, expiresAt: row.expires_at, pix: lookup?.pix ?? null },
      { includePix: Boolean(opts.includePix), unverified: Boolean(provider.checkStatus) && !lookup },
    );
    return { ok: true, payment: { state: "pendente", charge } };
  }

  const newest = rows[0];
  const newestStatus = status.get(newest.provider_charge_id);
  if (review || newestStatus === "divergente" || newestStatus === "estornado") return { ok: true, payment: { state: "em_analise" } };
  if (newestStatus === "pago") return { ok: true, payment: { state: "pago" } };
  if (newestStatus === "expirado" || newestStatus === "falhou") {
    return { ok: true, payment: { state: "nenhuma", last: { status: newestStatus, method: provider.methodOf?.(newest.provider_charge_id) ?? null } } };
  }
  return { ok: true, payment: { state: "nenhuma" } };
}

export type ReconcileReport = { checked: number; changed: number; confirmed: number; errors: number };

/**
 * Consulta no provedor as cobranças pendentes recentes e grava o que mudou. Usada pelo aviso que não diz qual
 * cobrança foi paga (Pix da Blu) e pela conferência diária (pagamento cujo aviso se perdeu, Pix vencido).
 * - `method`: só as cobranças dessa forma.
 * - `amountCents`: consulta primeiro as do mesmo valor e para na primeira paga com esse valor (um aviso = um pagamento).
 */
export async function reconcilePendingCharges(opts: { method?: OnlineMethod; amountCents?: number | null; maxAgeDays?: number; limit?: number } = {}): Promise<ReconcileReport> {
  const report: ReconcileReport = { checked: 0, changed: 0, confirmed: 0, errors: 0 };
  const provider = activePaymentProvider();
  if (!provider?.checkStatus) return report;
  const db = createServiceClient();
  if (!db) throw new Error("Falta SUPABASE_SERVICE_ROLE_KEY.");

  const since = new Date(Date.now() - (opts.maxAgeDays ?? 35) * 24 * 60 * 60_000).toISOString();
  const { data, error } = await db
    .from("payment_charges")
    .select(CHARGE_COLUMNS)
    .eq("provider", provider.id)
    .eq("status", "pendente")
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(opts.limit ?? 50);
  if (error) throw new Error(`payment_charges: ${error.message}`);

  let rows = ((data ?? []) as ChargeRow[]).filter((r) => !opts.method || provider.methodOf?.(r.provider_charge_id) === opts.method);
  const amount = opts.amountCents ?? null;
  if (amount) rows = [...rows.filter((r) => r.amount_cents === amount), ...rows.filter((r) => r.amount_cents !== amount)];

  // Em grupos pequenos: a API do provedor e o tempo da função agradecem.
  for (let i = 0; i < rows.length; i += 5) {
    const group = rows.slice(i, i + 5);
    const results = await Promise.all(
      group.map(async (row) => {
        try {
          const { lookup, outcome } = await refreshCharge(provider, row);
          return { row, lookup, outcome };
        } catch (e) {
          console.error(`[pagamento] ${provider.id}: conferência da cobrança ${row.provider_charge_id} falhou.`, e instanceof Error ? e.message : e);
          return null;
        }
      }),
    );
    for (const r of results) {
      report.checked += 1;
      if (!r) {
        report.errors += 1;
        continue;
      }
      if (r.outcome !== "pendente") report.changed += 1;
      if (r.outcome === "pago") report.confirmed += 1;
    }
    if (amount && results.some((r) => r && r.outcome === "pago" && r.row.amount_cents === amount)) break;
  }
  return report;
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
