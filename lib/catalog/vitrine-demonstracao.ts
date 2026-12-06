import { PRODUTOS_DA_VITRINE } from "@/config/demonstracao";
import { DEMO_CATEGORIES, DEMO_PRODUCTS } from "./demo-data";
import type { Category, Product } from "./types";

/**
 * Vitrine de demonstração (temporária, ver config/demonstracao.ts): junta ao catálogo os produtos de demonstração da
 * lista, marcados com `demoCheckout`. Funções puras, testadas sem banco.
 *
 * - Catálogo real (Supabase): os produtos entram no FIM da lista (produto real sempre vem antes).
 * - Modo demonstração: o produto já está na lista; só ganha a marca, no mesmo lugar.
 * - Produto real com o mesmo endereço (slug) vence: a demonstração some sozinha quando a loja cadastrar o de verdade.
 */
export function withShowcaseProducts(
  products: Product[],
  slugs: readonly string[] = PRODUTOS_DA_VITRINE,
  demoProducts: Product[] = DEMO_PRODUCTS,
): Product[] {
  const wanted = new Set(slugs);
  const realSlugs = new Set(products.filter((p) => !p.isDemo).map((p) => p.slug));
  const showcase = new Map(
    demoProducts
      .filter((p) => p.isDemo && wanted.has(p.slug) && !realSlugs.has(p.slug))
      .map((p): [string, Product] => [p.id, { ...p, demoCheckout: true }]),
  );
  const merged = products.map((p) => showcase.get(p.id) ?? p);
  const present = new Set(merged.map((p) => p.id));
  return [...merged, ...[...showcase.values()].filter((p) => !present.has(p.id))];
}

/** Garante a categoria de cada produto da vitrine (o banco novo já tem "cadeiras"; se faltar, entra a da demonstração). */
export function withShowcaseCategories(
  categories: Category[],
  products: Product[],
  demoCategories: Category[] = DEMO_CATEGORIES,
): Category[] {
  const slugs = new Set(categories.map((c) => c.slug));
  const needed = new Set(products.filter((p) => p.demoCheckout && p.category).map((p) => p.category!.slug));
  const missing = demoCategories.filter((c) => needed.has(c.slug) && !slugs.has(c.slug));
  return missing.length ? [...categories, ...missing] : categories;
}
