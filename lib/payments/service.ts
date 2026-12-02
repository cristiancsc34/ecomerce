import "server-only";
import { createHash, randomBytes } from "node:crypto";
import QRCode from "qrcode";
import { brand } from "@/config/brand";
import { siteUrl } from "@/config/site";
import { getOrderTracking } from "@/lib/orders/tracking";
import type { OrderStatus } from "@/lib/orders/status";
import { createServiceClient } from "@/lib/supabase/service";
import { activePaymentProvider } from ".";
import { ChargeNotFoundError, ProviderApiError, type ChargeLookup, type ChargeStatus, type OnlineMethod, type PaymentProvider, type PixCharge } from "./types";

/** Cobrança aberta de provedor sem consulta (Mercado Pago, simulado) é reaproveitada por este tempo. */
const REUSE_MS = 24 * 60 * 60_000;
/** Quantas cobranças pendentes do mesmo pedido são consultadas de cada vez (o cliente pode ter aberto Pix e cartão). */
const PENDING_PER_ORDER = 5;
/** Cobrança paga com valor diferente ou estornada antes da confirmação: dinheiro em conferência pela equipe. */
const REVIEW_STATUSES = ["divergente", "estornado"];

/** Etapas em que o pedido já foi pago. */
const PAID_ORDER_STATUSES: ReadonlySet<OrderStatus> = new Set(["pago", "em_preparacao", "enviado", "saiu_para_entrega", "entregue"]);

const GENERIC_ERROR = "Não foi possível abrir o pagamento agora. Tente de novo em instantes ou fale com o atendimento.";
const PREVIOUS_UNCHECKED =
  "Não conseguimos conferir com o banco o pagamento que você já abriu. Se já pagou, não pague de novo: tente de novo em instantes.";
const CHECK_ERROR = "Não foi possível consultar o pagamento agora.";

/** Pix para mostrar na página do pedido. O QR Code é gerado aqui, a partir do copia e cola da Blu. */
export type PixView = { copyPaste: string; qrCodeSrc: string | null; expiresAt: string | null };

/** Cobrança aberta, do jeito que a página do pedido precisa. */
export type OpenCharge = {
  /** Identifica a cobrança na página (resumo do identificador, não serve para consultar nada). */
  ref: string;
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

/** Resumo do identificador da cobrança para a página (não serve para consultar nada no provedor). */
const chargeRef = (provider: PaymentProvider, providerChargeId: string) =>
  createHash("sha256").update(`${provider.id}:${providerChargeId}`).digest("hex").slice(0, 16);

async function openCharge(
  provider: PaymentProvider,
  charge: { providerChargeId: string; checkoutUrl: string | null; expiresAt: string | null; pix?: PixCharge | null },
  opts: { includePix: boolean; unverified?: boolean },
): Promise<OpenCharge> {
  return {
    ref: chargeRef(provider, charge.providerChargeId),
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
  // pago_duplicado: o pedido já estava pago (ou encerrado) por outra cobrança; a equipe recebeu o alerta.
  if (result === "confirmado" || result === "ja_pago" || result === "pago_duplicado") return "pago";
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

/**
 * Cobranças pendentes do pedido, a última escolhida pelo cliente primeiro (`updated_at`: criação ou reaproveitamento,
 * ver touchCharge). Assim a página mostra sempre a forma que o cliente escolheu por último.
 */
async function pendingCharges(db: Db, provider: PaymentProvider, orderId: string): Promise<ChargeRow[]> {
  const { data, error } = await db
    .from("payment_charges")
    .select(CHARGE_COLUMNS)
    .eq("order_id", orderId)
    .eq("provider", provider.id)
    .eq("status", "pendente")
    .order("updated_at", { ascending: false })
    .limit(PENDING_PER_ORDER);
  if (error) throw new Error(`payment_charges: ${error.message}`);
  return (data ?? []) as ChargeRow[];
}

/** O pedido tem pagamento em conferência (valor diferente ou estorno)? Então ninguém paga de novo. */
async function hasChargeInReview(db: Db, provider: PaymentProvider, orderId: string): Promise<boolean> {
  const { data, error } = await db
    .from("payment_charges")
    .select("id")
    .eq("order_id", orderId)
    .eq("provider", provider.id)
    .in("status", REVIEW_STATUSES)
    .limit(1);
  if (error) throw new Error(`payment_charges: ${error.message}`);
  return (data ?? []).length > 0;
}

/** Marca a cobrança como a escolhida agora (o gatilho do banco atualiza `updated_at`). */
async function touchCharge(db: Db, provider: PaymentProvider, providerChargeId: string): Promise<void> {
  const { error } = await db
    .from("payment_charges")
    .update({ updated_at: new Date().toISOString() })
    .eq("provider", provider.id)
    .eq("provider_charge_id", providerChargeId)
    .eq("status", "pendente");
  if (error) console.error(`[pagamento] ${provider.id}: não foi possível marcar a cobrança como a escolhida.`, error.message);
}

/** O provedor não conhece a cobrança (ex.: criada em outro ambiente): não dá para pagá-la nem consultá-la. */
const unknownAtProvider = (e: unknown) => e instanceof ProviderApiError && e.status === 404;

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
  let unchecked = false;
  try {
    if (await hasChargeInReview(db, provider, order.id)) return { ok: true, payment: { state: "em_analise" } };
    for (const row of await pendingCharges(db, provider, order.id)) {
      const sameAmount = row.amount_cents === order.total_cents;
      const sameMethod = !chosen || provider.methodOf?.(row.provider_charge_id) === chosen;
      if (provider.checkStatus) {
        let refreshed: Awaited<ReturnType<typeof refreshCharge>>;
        try {
          refreshed = await refreshCharge(provider, row);
        } catch (e) {
          console.error(`[pagamento] ${provider.id}: falha ao consultar a cobrança do pedido ${order.code}.`, e instanceof Error ? e.message : e);
          // Sem saber se a cobrança aberta já foi paga, não abre outra (o cliente pagaria duas vezes). A que o
          // provedor não conhece (outro ambiente) não pode ser paga: essa não segura o cliente.
          if (!unknownAtProvider(e)) unchecked = true;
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
  } catch (e) {
    console.error(`[pagamento] ${provider.id}: falha ao ler as cobranças do pedido ${order.code}.`, e instanceof Error ? e.message : e);
    return { ok: false, error: GENERIC_ERROR };
  }
  if (reuse) {
    const { row, pix } = reuse;
    await touchCharge(db, provider, row.provider_charge_id);
    const charge = await openCharge(provider, { providerChargeId: row.provider_charge_id, checkoutUrl: row.checkout_url, expiresAt: row.expires_at, pix }, { includePix: true });
    return { ok: true, payment: { state: "pendente", charge } };
  }
  if (unchecked) return { ok: false, error: PREVIOUS_UNCHECKED };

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
 * atrasar. O Pix (copia e cola e QR Code) só vai quando a página ainda não mostra esse Pix (`pixShown` = `ref` do
 * Pix que está na tela).
 */
export async function checkPayment(code: string, token: string, opts: { pixShown?: string | null } = {}): Promise<PaymentResult> {
  const loaded = await loadOrder(code, token, CHECK_ERROR);
  if (loaded.kind === "done") return loaded.result;
  const { provider, db, order } = loaded;

  let pending: ChargeRow[];
  let newest: ChargeRow | null;
  try {
    // Dinheiro em conferência vem antes de tudo: com ele, a página nunca pede outro pagamento.
    if (await hasChargeInReview(db, provider, order.id)) return { ok: true, payment: { state: "em_analise" } };
    pending = await pendingCharges(db, provider, order.id);
    const { data, error } = await db
      .from("payment_charges")
      .select(CHARGE_COLUMNS)
      .eq("order_id", order.id)
      .eq("provider", provider.id)
      .order("updated_at", { ascending: false })
      .limit(1);
    if (error) throw new Error(`payment_charges: ${error.message}`);
    newest = ((data ?? []) as ChargeRow[])[0] ?? null;
  } catch (e) {
    console.error(`[pagamento] ${provider.id}: falha ao ler as cobranças do pedido ${order.code}.`, e instanceof Error ? e.message : e);
    return { ok: false, error: CHECK_ERROR };
  }
  if (!newest) return { ok: true, payment: { state: "nenhuma" } };

  // A primeira pendente é a última que o cliente escolheu (pendingCharges); é ela que a página mostra.
  let current: { row: ChargeRow; lookup: ChargeLookup | null } | null = null;
  let review = false;
  let closed: { status: "expirado" | "falhou"; method: OnlineMethod | null } | null = null;

  for (const row of pending) {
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
      // Se a última escolha venceu, a página avisa e o cliente escolhe de novo (não troca sozinha por uma mais antiga).
      if (outcome === "pendente" && !current && !closed && row.amount_cents === order.total_cents) current = { row, lookup };
      if (outcome === "fechada" && !current && !closed && (lookup.status === "expirado" || lookup.status === "falhou")) {
        closed = { status: lookup.status, method: provider.methodOf?.(row.provider_charge_id) ?? null };
      }
    } catch (e) {
      console.error(`[pagamento] ${provider.id}: falha ao consultar a cobrança do pedido ${order.code}.`, e instanceof Error ? e.message : e);
      if (!current && !closed && row.amount_cents === order.total_cents && !unknownAtProvider(e)) current = { row, lookup: null };
    }
  }

  if (review) return { ok: true, payment: { state: "em_analise" } };
  if (current) {
    const { row, lookup } = current;
    const charge = await openCharge(
      provider,
      { providerChargeId: row.provider_charge_id, checkoutUrl: row.checkout_url, expiresAt: row.expires_at, pix: lookup?.pix ?? null },
      { includePix: chargeRef(provider, row.provider_charge_id) !== (opts.pixShown ?? null), unverified: Boolean(provider.checkStatus) && !lookup },
    );
    return { ok: true, payment: { state: "pendente", charge } };
  }

  // Nada aberto: diz como terminou a última tentativa (venceu ou foi recusada), se for o caso.
  if (closed) return { ok: true, payment: { state: "nenhuma", last: closed } };
  if (newest.status === "pago") return { ok: true, payment: { state: "pago" } };
  if (newest.status === "expirado" || newest.status === "falhou") {
    return { ok: true, payment: { state: "nenhuma", last: { status: newest.status, method: provider.methodOf?.(newest.provider_charge_id) ?? null } } };
  }
  return { ok: true, payment: { state: "nenhuma" } };
}

export type ReconcileReport = {
  checked: number;
  changed: number;
  confirmed: number;
  /** Falhas ao consultar o provedor (sem contar cobrança que o provedor não conhece). */
  errors: number;
  /** Havia mais pendentes do que o limite: as que sobraram ficam para a próxima conferência. */
  truncated: boolean;
};

/**
 * Consulta no provedor as cobranças pendentes recentes e grava o que mudou. Usada pelo aviso que não diz qual
 * cobrança foi paga (Pix da Blu) e pela conferência diária (pagamento cujo aviso se perdeu, Pix vencido).
 * - `method`: só as cobranças dessa forma (filtrado no banco, antes do limite).
 * - `amountCents`: consulta primeiro todas as do mesmo valor e para na primeira paga com esse valor (um aviso = um
 *   pagamento); depois, as outras (pagamento com valor diferente do pedido).
 */
export async function reconcilePendingCharges(opts: { method?: OnlineMethod; amountCents?: number | null; maxAgeDays?: number; limit?: number } = {}): Promise<ReconcileReport> {
  const report: ReconcileReport = { checked: 0, changed: 0, confirmed: 0, errors: 0, truncated: false };
  const provider = activePaymentProvider();
  if (!provider?.checkStatus) return report;
  const db = createServiceClient();
  if (!db) throw new Error("Falta SUPABASE_SERVICE_ROLE_KEY.");

  const limit = opts.limit ?? 50;
  const since = new Date(Date.now() - (opts.maxAgeDays ?? 35) * 24 * 60 * 60_000).toISOString();
  const prefix = opts.method ? provider.chargeIdPrefix?.(opts.method) : undefined;
  const amount = opts.amountCents && opts.amountCents > 0 ? opts.amountCents : null;

  const query = async (sameAmount: boolean | null): Promise<ChargeRow[]> => {
    let q = db.from("payment_charges").select(CHARGE_COLUMNS).eq("provider", provider.id).eq("status", "pendente").gte("created_at", since);
    if (prefix) q = q.like("provider_charge_id", `${prefix}%`);
    if (amount && sameAmount === true) q = q.eq("amount_cents", amount);
    if (amount && sameAmount === false) q = q.neq("amount_cents", amount);
    const { data, error } = await q.order("created_at", { ascending: false }).limit(limit + 1);
    if (error) throw new Error(`payment_charges: ${error.message}`);
    const rows = ((data ?? []) as ChargeRow[]).filter((r) => !opts.method || provider.methodOf?.(r.provider_charge_id) === opts.method);
    if (rows.length > limit) report.truncated = true;
    return rows.slice(0, limit);
  };

  // Em grupos pequenos: a API do provedor e o tempo da função agradecem. Devolve true quando achou o pagamento do aviso.
  const check = async (rows: ChargeRow[]): Promise<boolean> => {
    for (let i = 0; i < rows.length; i += 5) {
      const group = rows.slice(i, i + 5);
      const results = await Promise.all(
        group.map(async (row) => {
          try {
            const { outcome } = await refreshCharge(provider, row);
            return { row, outcome, failed: false };
          } catch (e) {
            // Cobrança que o provedor não conhece (outro ambiente) não é falha: não há o que conferir nela.
            if (unknownAtProvider(e)) return { row, outcome: "pendente" as const, failed: false };
            console.error(`[pagamento] ${provider.id}: conferência da cobrança ${row.provider_charge_id} falhou.`, e instanceof Error ? e.message : e);
            return { row, outcome: "pendente" as const, failed: true };
          }
        }),
      );
      for (const r of results) {
        report.checked += 1;
        if (r.failed) report.errors += 1;
        if (r.outcome !== "pendente") report.changed += 1;
        if (r.outcome === "pago") report.confirmed += 1;
      }
      if (amount && results.some((r) => r.outcome === "pago" && r.row.amount_cents === amount)) return true;
    }
    return false;
  };

  if (amount) {
    if (!(await check(await query(true)))) await check(await query(false));
  } else {
    await check(await query(null));
  }
  if (report.truncated) console.warn(`[pagamento] ${provider.id}: mais de ${limit} cobranças pendentes; as mais antigas ficam para a próxima conferência.`);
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
  if (error) {
    // P0002: o provedor avisou uma cobrança que o site não registrou (link criado à mão no portal, por exemplo).
    if (error.code === "P0002") throw new ChargeNotFoundError(`confirm_order_payment: ${error.message}`);
    throw new Error(`confirm_order_payment: ${error.message}`);
  }
  const result = String(data);
  if (result === "pago_duplicado") {
    console.warn(`[pagamento] ${provider}: cobrança ${update.providerChargeId} paga com o pedido já pago ou encerrado. Alerta gravado no pedido.`);
  }
  return result;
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
