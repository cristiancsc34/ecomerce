import { describe, expect, it } from "vitest";
import { PRODUTOS_DA_VITRINE, vitrineDemonstracaoLigada } from "@/config/demonstracao";
import { productKnowledge } from "@/lib/assistant/knowledge";
import { quoteCart } from "@/lib/cart/quote";
import { DEMO_CATEGORIES, DEMO_PRODUCTS } from "@/lib/catalog/demo-data";
import { withShowcaseCategories, withShowcaseProducts } from "@/lib/catalog/vitrine-demonstracao";
import { DEMO_SHIPPING_OPTIONS } from "@/lib/demonstracao/frete";
import { advanceDemoOrder, demoTracking, newDemoOrder, nextDemoStep, parseDemoOrder, type DemoOrder } from "@/lib/demonstracao/pedido";
import type { DeliveryMethod } from "@/lib/orders/status";
import { makeProduct } from "./factories";

const env = (vars: Record<string, string>) => vars as unknown as NodeJS.ProcessEnv;
const poltrona = DEMO_PRODUCTS.find((p) => p.slug === "poltrona-azul")!;
const cadeira = DEMO_PRODUCTS.find((p) => p.slug === "cadeira-cinza-trama")!;

describe("chave da vitrine de demonstração", () => {
  it("vem ligada e mostra só a Poltrona Azul", () => {
    expect(vitrineDemonstracaoLigada(env({}))).toBe(true);
    expect(PRODUTOS_DA_VITRINE).toEqual(["poltrona-azul"]);
  });

  it("VITRINE_DEMONSTRACAO=0 na Vercel desliga sem mexer no código", () => {
    expect(vitrineDemonstracaoLigada(env({ VITRINE_DEMONSTRACAO: "0" }))).toBe(false);
    expect(vitrineDemonstracaoLigada(env({ VITRINE_DEMONSTRACAO: "false" }))).toBe(false);
    expect(vitrineDemonstracaoLigada(env({ VITRINE_DEMONSTRACAO: "1" }))).toBe(true);
  });
});

describe("catálogo com a vitrine", () => {
  it("catálogo real vazio: a poltrona entra, marcada para a compra de demonstração e ainda como demonstração", () => {
    const list = withShowcaseProducts([]);
    expect(list.map((p) => p.slug)).toEqual(["poltrona-azul"]);
    expect(list[0]).toMatchObject({ demoCheckout: true, isDemo: true, priceCents: null });
  });

  it("produto real vem antes; a demonstração vai para o fim", () => {
    const real = makeProduct({ slug: "sofa-real", isDemo: false });
    expect(withShowcaseProducts([real]).map((p) => p.slug)).toEqual(["sofa-real", "poltrona-azul"]);
  });

  it("produto real com o mesmo endereço vence: a demonstração some sozinha", () => {
    const real = makeProduct({ slug: "poltrona-azul", isDemo: false });
    const list = withShowcaseProducts([real]);
    expect(list).toHaveLength(1);
    expect(list[0].isDemo).toBe(false);
    expect(list[0].demoCheckout).toBeUndefined();
  });

  it("modo demonstração: marca a poltrona no mesmo lugar e não mexe na cadeira", () => {
    const list = withShowcaseProducts(DEMO_PRODUCTS);
    expect(list.map((p) => p.slug)).toEqual(DEMO_PRODUCTS.map((p) => p.slug));
    expect(list.find((p) => p.slug === "poltrona-azul")?.demoCheckout).toBe(true);
    expect(list.find((p) => p.slug === "cadeira-cinza-trama")?.demoCheckout).toBeUndefined();
  });

  it("garante a categoria da poltrona sem duplicar", () => {
    const products = withShowcaseProducts([]);
    expect(withShowcaseCategories([], products).map((c) => c.slug)).toEqual(["cadeiras"]);
    expect(withShowcaseCategories(DEMO_CATEGORIES, products)).toHaveLength(DEMO_CATEGORIES.length);
  });

  it("fotos da poltrona: texto alternativo e pelo menos 500 px de lado", () => {
    const images = poltrona.media.filter((m) => m.type === "image");
    expect(images.length).toBeGreaterThanOrEqual(4);
    for (const m of images) {
      expect(m.altText.length).toBeGreaterThan(10);
      expect(Math.min(m.width ?? 0, m.height ?? 0)).toBeGreaterThanOrEqual(500);
    }
  });
});

describe("sacola com o produto da vitrine", () => {
  const showcase = { ...poltrona, demoCheckout: true };

  it("fica na sacola sem preço (nenhum valor inventado) e segue para a compra de demonstração", () => {
    const quote = quoteCart([{ productId: showcase.id, variantId: null, quantity: 2 }], [showcase]);
    expect(quote.issues).toEqual([]);
    expect(quote.lines).toHaveLength(1);
    expect(quote.lines[0]).toMatchObject({ unitPriceCents: null, lineTotalCents: null, demoCheckout: true, quantity: 2 });
    expect(quote.subtotalCents).toBe(0);
    expect(quote.demoCheckout).toBe(true);
  });

  it("produto de demonstração fora da vitrine continua saindo da sacola", () => {
    const quote = quoteCart([{ productId: cadeira.id, variantId: null, quantity: 1 }], [cadeira]);
    expect(quote.lines).toHaveLength(0);
    expect(quote.demoCheckout).toBe(false);
  });

  it("misturada com produto real: não vira compra de demonstração e o subtotal é só do real", () => {
    const real = makeProduct({ priceCents: 10000, variants: [], stockQuantity: null });
    const quote = quoteCart(
      [
        { productId: showcase.id, variantId: null, quantity: 1 },
        { productId: real.id, variantId: null, quantity: 1 },
      ],
      [showcase, real],
    );
    expect(quote.lines).toHaveLength(2);
    expect(quote.demoCheckout).toBe(false);
    expect(quote.hasDemoItems).toBe(true);
    expect(quote.subtotalCents).toBe(10000);
  });
});

describe("frete da demonstração", () => {
  it("valor a combinar e nenhum prazo (nada inventado)", () => {
    expect(DEMO_SHIPPING_OPTIONS.length).toBeGreaterThan(0);
    for (const o of DEMO_SHIPPING_OPTIONS) {
      expect(o.priceCents).toBeNull();
      expect(o.daysMin).toBeNull();
      expect(o.daysMax).toBeNull();
    }
  });
});

describe("pedido de demonstração", () => {
  const base = (deliveryMethod: DeliveryMethod): DemoOrder =>
    newDemoOrder(
      {
        firstName: "Ana",
        deliveryMethod,
        place: { bairro: "Centro", cidade: "São Paulo", uf: "SP" },
        paymentMethod: "pix",
        items: [{ name: poltrona.name, variantName: null, quantity: 1 }],
      },
      new Date("2026-12-06T12:00:00Z"),
    );

  const walk = (order: DemoOrder) => {
    const path: string[] = [];
    let current = order;
    for (let next = nextDemoStep(current); next; next = nextDemoStep(current)) {
      path.push(`${next.to} (${next.label})`);
      current = advanceDemoOrder(current, new Date("2026-12-06T12:05:00Z"));
    }
    return { path, final: current };
  };

  it("entrega da loja: pagamento, preparação, agendamento, saída e entrega, com os botões do painel", () => {
    const { path, final } = walk(base("entrega_propria"));
    expect(path).toEqual([
      "pago (Confirmar pagamento)",
      "em_preparacao (Começar a preparar)",
      "enviado (Agendar a entrega)",
      "saiu_para_entrega (Saiu para entrega)",
      "entregue (Marcar como entregue)",
    ]);
    expect(final.status).toBe("entregue");
    expect(final.events.map((e) => e.status)).toEqual(["recebido", "pago", "em_preparacao", "enviado", "saiu_para_entrega", "entregue"]);
    expect(advanceDemoOrder(final)).toBe(final);
  });

  it("retirada e transportadora seguem as etapas de cada forma", () => {
    expect(walk(base("retirada")).path).toEqual([
      "pago (Confirmar pagamento)",
      "em_preparacao (Começar a preparar)",
      "entregue (Cliente retirou)",
    ]);
    expect(walk(base("transportadora")).path).toContain("enviado (Entregar à transportadora)");
  });

  it("na tela do cliente: sem data, sem rastreio inventado e sem endereço na retirada", () => {
    const tracking = demoTracking(base("entrega_propria"));
    expect(tracking).toMatchObject({ code: "DEMO", scheduledDate: null, trackingCode: null, carrier: null, shippingCents: null });
    expect(tracking.place).toEqual({ bairro: "Centro", cidade: "São Paulo", uf: "SP" });
    expect(demoTracking(base("retirada")).place).toEqual({});
  });

  it("ignora dado estranho guardado no navegador", () => {
    expect(parseDemoOrder("")).toBeNull();
    expect(parseDemoOrder("{")).toBeNull();
    expect(parseDemoOrder(JSON.stringify({ firstName: "x", status: "inventado" }))).toBeNull();
    const ok = base("entrega_propria");
    expect(parseDemoOrder(JSON.stringify(ok))).toEqual(ok);
  });
});

describe("assistente", () => {
  it("avisa que a poltrona da vitrine é demonstração, não produto à venda", () => {
    expect(productKnowledge({ ...poltrona, demoCheckout: true })).toContain("PRODUTO DE DEMONSTRAÇÃO, não está à venda");
    expect(productKnowledge(poltrona)).not.toContain("PRODUTO DE DEMONSTRAÇÃO");
  });
});
