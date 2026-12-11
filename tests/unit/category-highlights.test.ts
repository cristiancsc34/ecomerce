import { describe, expect, it } from "vitest";
import { categoryHighlights } from "@/components/catalog/category-highlights";
import { DEMO_PRODUCTS } from "@/lib/catalog/demo-data";

describe("destaques das categorias na home", () => {
  it("só mostra categoria com produto, com a foto real ¾ e a contagem", () => {
    const cats = [
      { slug: "cadeiras", name: "Cadeiras e poltronas" },
      { slug: "mesas", name: "Mesas" },
    ];
    const r = categoryHighlights(cats, DEMO_PRODUCTS);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ slug: "cadeiras", count: DEMO_PRODUCTS.length });
    expect(r[0].image?.url).toContain("tres-quartos");
  });

  it("sem produtos, não mostra nada", () => {
    expect(categoryHighlights([{ slug: "mesas", name: "Mesas" }], [])).toEqual([]);
  });
});
