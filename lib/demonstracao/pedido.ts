import { DEMO_ORDER_CODE } from "@/config/demonstracao";
import {
  customerSteps,
  DELIVERY_METHODS,
  ORDER_STATUSES,
  staffActions,
  type DeliveryMethod,
  type OrderStatus,
} from "@/lib/orders/status";
import type { OrderTracking } from "@/lib/orders/tracking";
import { SITE_PAYMENT_METHODS, type SitePaymentMethod } from "@/lib/validation/checkout";

/**
 * PEDIDO DE DEMONSTRAÇÃO (vitrine temporária, ver config/demonstracao.ts).
 *
 * Nada vai para o banco nem para o painel: o pedido fica só nesta aba do navegador (sessionStorage), com o mínimo para
 * a página de acompanhamento — primeiro nome, bairro/cidade/UF, forma de entrega e de pagamento e os itens. Celular,
 * e-mail e endereço completo não são guardados. Sem preço, sem prazo e sem data inventados.
 */

export type DemoOrder = {
  firstName: string;
  deliveryMethod: DeliveryMethod;
  place: { bairro: string; cidade: string; uf: string };
  paymentMethod: SitePaymentMethod;
  items: { name: string; variantName: string | null; quantity: number }[];
  status: OrderStatus;
  /** Cada etapa simulada, com a hora em que a pessoa tocou no botão (nunca uma data inventada). */
  events: { status: OrderStatus; note: string | null; at: string }[];
};

const STORAGE_KEY = "azconfort:demonstracao:pedido";

export function newDemoOrder(
  input: Pick<DemoOrder, "firstName" | "deliveryMethod" | "place" | "paymentMethod" | "items">,
  now: Date = new Date(),
): DemoOrder {
  return {
    ...input,
    status: "recebido",
    events: [{ status: "recebido", note: "Pedido de demonstração: nada foi registrado na loja.", at: now.toISOString() }],
  };
}

/** Próxima etapa do caminho feliz, com o nome do botão que a equipe toca no painel (ou null no fim). */
export function nextDemoStep(order: Pick<DemoOrder, "status" | "deliveryMethod">): { to: OrderStatus; label: string } | null {
  const steps = customerSteps(order.deliveryMethod);
  const action = staffActions(order.status, order.deliveryMethod).find((a) => a.primary && steps.includes(a.to));
  return action ? { to: action.to, label: action.label } : null;
}

/** Avança uma etapa (a mesma ordem do painel e do banco). No fim, devolve o pedido igual. */
export function advanceDemoOrder(order: DemoOrder, now: Date = new Date()): DemoOrder {
  const next = nextDemoStep(order);
  if (!next) return order;
  return { ...order, status: next.to, events: [...order.events, { status: next.to, note: null, at: now.toISOString() }] };
}

/**
 * O pedido no formato da página "Acompanhar pedido", para mostrar exatamente a mesma tela do cliente. Os campos de
 * valor vão zerados só para cumprir o tipo: a página, no modo demonstração, não mostra nenhum valor.
 */
export function demoTracking(order: DemoOrder): OrderTracking {
  const paid = order.events.find((e) => e.status === "pago");
  return {
    code: DEMO_ORDER_CODE,
    status: order.status,
    customerFirstName: order.firstName,
    createdAt: order.events[0]?.at ?? new Date(0).toISOString(),
    paidAt: paid?.at ?? null,
    deliveryMethod: order.deliveryMethod,
    carrier: null,
    trackingCode: null,
    trackingUrl: null,
    scheduledDate: null,
    scheduledWindow: null,
    assembly: false,
    place: order.deliveryMethod === "retirada" ? {} : order.place,
    subtotalCents: 0,
    shippingCents: null,
    discountCents: 0,
    totalCents: 0,
    items: order.items.map((i) => ({ ...i, unitPriceCents: 0 })),
    events: order.events,
  };
}

function isDemoOrder(value: unknown): value is DemoOrder {
  if (!value || typeof value !== "object") return false;
  const o = value as Partial<DemoOrder>;
  return (
    typeof o.firstName === "string" &&
    DELIVERY_METHODS.includes(o.deliveryMethod as DeliveryMethod) &&
    SITE_PAYMENT_METHODS.includes(o.paymentMethod as SitePaymentMethod) &&
    ORDER_STATUSES.includes(o.status as OrderStatus) &&
    typeof o.place === "object" &&
    o.place !== null &&
    Array.isArray(o.items) &&
    o.items.every((i) => typeof i?.name === "string" && Number.isInteger(i?.quantity)) &&
    Array.isArray(o.events) &&
    o.events.length > 0 &&
    o.events.every((e) => ORDER_STATUSES.includes(e?.status as OrderStatus) && typeof e?.at === "string")
  );
}

/** Avisa a página aberta que o pedido de demonstração mudou (o evento "storage" só chega às outras abas). */
export const DEMO_ORDER_EVENT = "azconfort:demonstracao:pedido-mudou";

export function saveDemoOrder(order: DemoOrder): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(order));
  } catch {
    // Navegação privada sem armazenamento: a página mostra o aviso de pedido não encontrado.
  }
  window.dispatchEvent(new Event(DEMO_ORDER_EVENT));
}

/** Texto guardado nesta aba ("" sem pedido). Texto, e não objeto, para servir de "foto" estável ao React. */
export function readDemoOrderRaw(): string {
  try {
    return sessionStorage.getItem(STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

export function parseDemoOrder(raw: string): DemoOrder | null {
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return isDemoOrder(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function clearDemoOrder(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nada a limpar.
  }
  window.dispatchEvent(new Event(DEMO_ORDER_EVENT));
}
