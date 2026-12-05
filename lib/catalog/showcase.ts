/**
 * Vitrine de demonstração (issue #29).
 *
 * Produto de demonstração aparece na loja só para apresentar fotos, 3D e AR: sem preço, sem sacola e sem pedido.
 * Duas origens:
 * - linhas `is_demo` em rascunho no banco (precisam da migração `20261202000100_vitrine_demo`);
 * - os dois produtos do próprio repositório (`demo-data.ts`, mídias em `public/demo`): Poltrona Azul (com o 3D) e
 *   Cadeira Cinza Trama. Eles não dependem de nada no banco, então voltam mesmo com o banco novo vazio.
 *
 * Os do repositório saem sozinhos da vitrine quando o primeiro produto real for publicado. Se o banco já tiver um
 * produto com o mesmo slug, vale o do banco.
 */
import { DEMO_CATEGORY, DEMO_PRODUCTS } from "./demo-data";
import type { Category, Product } from "./types";

/** Tira o preço (do banco ou de qualquer variação) e marca como só vitrine. */
export function toShowcase(product: Product): Product {
  return {
    ...product,
    showcaseOnly: true,
    priceCents: null,
    compareAtPriceCents: null,
    variants: product.variants.map((v) => ({ ...v, priceCents: null })),
  };
}

/** Já existe produto real (publicado e não demonstração) no catálogo. */
export function hasRealProducts(products: Product[]): boolean {
  return products.some((p) => !p.isDemo && p.status === "published");
}

/**
 * Catálogo do banco mais os dois produtos de demonstração do repositório, enquanto não houver produto real.
 * Se o banco tiver uma categoria com o mesmo slug da categoria de demonstração, o produto usa a do banco.
 */
export function withRepositoryShowcase(products: Product[], categories: Category[] = []): Product[] {
  if (hasRealProducts(products)) return products;
  const slugs = new Set(products.map((p) => p.slug));
  const dbCategory = categories.find((c) => c.slug === DEMO_CATEGORY.slug);
  const category = dbCategory
    ? { id: dbCategory.id, slug: dbCategory.slug, name: dbCategory.name, requires3d: dbCategory.requires3d }
    : undefined;
  const extra = DEMO_PRODUCTS.filter((p) => !slugs.has(p.slug)).map((p) =>
    toShowcase(category ? { ...p, category } : p),
  );
  return [...products, ...extra];
}

/** Garante a categoria dos produtos de demonstração (sem produto, ela some do menu sozinha). */
export function withShowcaseCategory(categories: Category[]): Category[] {
  return categories.some((c) => c.slug === DEMO_CATEGORY.slug) ? categories : [...categories, DEMO_CATEGORY];
}
