import { describe, expect, it } from "vitest";
import { quoteCart } from "@/lib/cart/quote";
import { DEMO_CATEGORY } from "@/lib/catalog/demo-data";
import { hasRealProducts, withRepositoryShowcase, withShowcaseCategory } from "@/lib/catalog/showcase";
import type { Category } from "@/lib/catalog/types";
import { makeProduct } from "./factories";

/**
 * Poltrona Azul (com 3D) e Cadeira Cinza Trama voltam à vitrine a partir do repositório, sem depender de linha no
 * banco: o banco novo da produção está sem produto nenhum.
 */
describe("vitrine de demonstração com os produtos do repositório", () => {
  it("banco vazio: mostra a Poltrona Azul e a Cadeira Cinza, sem preço e só vitrine", () => {
    const lista = withRepositoryShowcase([]);
    expect(lista.map((p) => p.slug)).toEqual(["poltrona-azul", "cadeira-cinza-trama"]);
    for (const p of lista) {
      expect(p.isDemo).toBe(true);
      expect(p.showcaseOnly).toBe(true);
      expect(p.priceCents).toBeNull();
    }
  });

  it("a poltrona leva o 3D (GLB e USDZ do repositório) e todas as fotos têm alt", () => {
    const [poltrona, cadeira] = withRepositoryShowcase([]);
    const modelo = poltrona.media.find((m) => m.type === "model_3d");
    expect(modelo?.url).toBe("/demo/poltrona-azul.glb");
    expect(modelo?.usdzUrl).toBe("/demo/poltrona-azul.usdz");
    for (const m of [...poltrona.media, ...cadeira.media].filter((x) => x.type === "image")) {
      expect(m.altText.length).toBeGreaterThan(10);
      expect(Math.min(m.width ?? 0, m.height ?? 0)).toBeGreaterThanOrEqual(500);
    }
  });

  it("some sozinha quando o primeiro produto real for publicado", () => {
    const real = makeProduct({ slug: "sofa-real", isDemo: false, status: "published" });
    expect(hasRealProducts([real])).toBe(true);
    expect(withRepositoryShowcase([real]).map((p) => p.slug)).toEqual(["sofa-real"]);
  });

  it("rascunho comum não conta como produto real", () => {
    expect(hasRealProducts([makeProduct({ isDemo: false, status: "draft" })])).toBe(false);
  });

  it("se o banco já tiver a mesma demonstração (migração do #38), vale a do banco, sem repetir", () => {
    const doBanco = makeProduct({ slug: "poltrona-azul", isDemo: true, status: "draft", showcaseOnly: true });
    const lista = withRepositoryShowcase([doBanco]);
    expect(lista.filter((p) => p.slug === "poltrona-azul")).toHaveLength(1);
    expect(lista[0]).toBe(doBanco);
    expect(lista.map((p) => p.slug)).toContain("cadeira-cinza-trama");
  });

  it("usa a categoria do banco quando ela existe com o mesmo slug", () => {
    const doBanco: Category = { ...DEMO_CATEGORY, id: "11111111-1111-4111-8111-111111111111", name: "Cadeiras" };
    const lista = withRepositoryShowcase([], [doBanco]);
    expect(lista.every((p) => p.category?.id === doBanco.id)).toBe(true);
  });

  it("categoria de demonstração entra uma vez só", () => {
    expect(withShowcaseCategory([]).map((c) => c.slug)).toEqual([DEMO_CATEGORY.slug]);
    expect(withShowcaseCategory([DEMO_CATEGORY])).toHaveLength(1);
  });

  it("não entra na sacola", () => {
    const [poltrona] = withRepositoryShowcase([]);
    const quote = quoteCart([{ productId: poltrona.id, variantId: null, quantity: 1 }], [poltrona]);
    expect(quote.lines).toEqual([]);
    expect(quote.subtotalCents).toBe(0);
  });
});
