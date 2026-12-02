import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { describe, expect, it, vi } from "vitest";
import { makeMedia, makeProduct } from "./factories";

/**
 * Vitrine de demonstração (issue #29), na tela: a ficha e o card de um produto de demonstração do catálogo real
 * (`showcaseOnly`, como o repositório entrega) mostram o selo e a mensagem, sem preço e sem botão de compra, e a
 * página sai com noindex. Não usa CATALOG_SOURCE=demo (lá os produtos simulam a compra de propósito).
 */

const catalog = vi.hoisted(() => ({ product: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("next/server", async (importActual) => ({ ...(await importActual<typeof import("next/server")>()), connection: async () => {} }));
vi.mock("@/lib/catalog/queries", () => ({
  CATALOG_TAG: "catalog",
  getVisibleProducts: async () => (catalog.product ? [catalog.product] : []),
  getVisibleProductBySlug: async () => catalog.product,
}));

const { toShowcase } = await import("@/lib/catalog/repository");
const { PurchasePanel } = await import("@/components/product/purchase-panel");
const { ProductCard } = await import("@/components/product/product-card");
const productPage = await import("@/app/(store)/produtos/[slug]/page");

const router = { push() {}, replace() {}, back() {}, forward() {}, refresh() {}, prefetch() {} };
const withRouter = (el: ReturnType<typeof createElement>) =>
  renderToStaticMarkup(createElement(AppRouterContext.Provider, { value: router as never }, el));
const labels = (html: string) => [...html.matchAll(/<(button|a)\b[^>]*>([\s\S]*?)<\/\1>/g)].map((m) => m[2].replace(/<[^>]+>/g, "").trim());

const poltrona = toShowcase(
  makeProduct({ name: "Poltrona Azul", slug: "poltrona-azul", isDemo: true, priceCents: 50000, variants: [], media: [makeMedia({ url: "https://cdn/poltrona.jpg" })] }),
);

describe("ficha do produto de demonstração", () => {
  it("mensagem no lugar do preço, sem Comprar agora nem Adicionar à sacola", () => {
    const html = withRouter(createElement(PurchasePanel, { product: poltrona, has3d: true }));
    expect(html).toContain("Produto de demonstração, ainda não está à venda");
    expect(html).not.toContain("R$");
    expect(html).not.toContain("Preço em breve");
    const buttons = labels(html);
    expect(buttons).not.toContain("Comprar agora");
    expect(buttons.join(" ")).not.toContain("Adicionar à sacola");
    // O 3D continua (a poltrona tem modelo).
    expect(buttons.join(" ")).toContain("3D");
  });

  it("página com noindex, nofollow", async () => {
    catalog.product = poltrona;
    const meta = await productPage.generateMetadata({ params: Promise.resolve({ slug: "poltrona-azul" }) } as never);
    expect(meta.robots).toEqual({ index: false, follow: false });
  });
});

describe("card da vitrine", () => {
  it("selo Demonstração, sem preço e com Ver produto", () => {
    const html = withRouter(createElement(ProductCard, { product: poltrona }));
    expect(html).toContain("Demonstração");
    expect(html).toContain("Ainda não está à venda");
    expect(html).toContain("Ver produto");
    expect(html).not.toContain("R$");
    expect(html).not.toContain("Comprar");
  });
});
