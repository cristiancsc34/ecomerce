import { describe, expect, it, vi } from "vitest";
import { productKnowledge } from "@/lib/assistant/knowledge";
import { quoteCart } from "@/lib/cart/quote";
import { makeProduct, makeVariant } from "./factories";

vi.mock("server-only", () => ({}));
const { toShowcase, VISIBLE_PRODUCTS_FILTER } = await import("@/lib/catalog/repository");

/** Vitrine de demonstração (issue #29): aparece na loja, sem preço, sem sacola e sem pedido. */
describe("vitrine de demonstração", () => {
  const poltrona = makeProduct({ name: "Poltrona Azul", slug: "poltrona-azul", isDemo: true, priceCents: 50000, compareAtPriceCents: 60000 });

  it("o preço do banco nunca sai do repositório", () => {
    const p = toShowcase(poltrona);
    expect(p.showcaseOnly).toBe(true);
    expect(p.priceCents).toBeNull();
    expect(p.compareAtPriceCents).toBeNull();
    const comVariacao = toShowcase(makeProduct({ isDemo: true, variants: [makeVariant({ priceCents: 7777 })] }));
    expect(comVariacao.variants.every((v) => v.priceCents === null)).toBe(true);
  });

  it("a consulta inclui demonstração só em rascunho, além dos publicados reais", () => {
    expect(VISIBLE_PRODUCTS_FILTER).toBe("and(status.eq.published,is_demo.eq.false),and(status.eq.draft,is_demo.eq.true)");
  });

  it("não entra na sacola, mesmo com o id mandado pelo navegador", () => {
    const quote = quoteCart([{ productId: poltrona.id, variantId: null, quantity: 1 }], [toShowcase(poltrona)]);
    expect(quote.lines).toEqual([]);
    expect(quote.subtotalCents).toBe(0);
    expect(quote.issues.join(" ")).toMatch(/demonstração e ainda não está à venda/);
  });

  it("o assistente não recebe preço e sabe que não está à venda", () => {
    const text = productKnowledge(toShowcase(poltrona));
    expect(text).toMatch(/Preço: produto de demonstração, ainda não está à venda/);
    expect(text).not.toMatch(/500,00|600,00/);
  });

  it("produto real e o modo demonstração (sem showcaseOnly) seguem como antes", () => {
    const real = makeProduct({ priceCents: 129900, variants: [] });
    const quote = quoteCart([{ productId: real.id, variantId: null, quantity: 1 }], [real]);
    expect(quote.lines).toHaveLength(1);
  });
});
