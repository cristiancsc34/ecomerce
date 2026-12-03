import "server-only";
import { catalogSource } from "@/config/site";
import { createPublicSupabaseClient } from "@/lib/supabase/public";
import { selectCategoriesWithFallback } from "./category-columns";
import { DEMO_CATEGORIES, DEMO_PRODUCTS } from "./demo-data";
import { devExamplesEnabled, withDevExamples } from "./dev-examples";
import { mapCategory, mapProduct, PUBLIC_PRODUCT_COLUMNS, type CategoryRow, type ProductRow } from "./mappers";
import type { Category, Product } from "./types";

/** Fonte de dados da vitrine. Retorna apenas o que pode ser exibido ao público. */
export interface CatalogRepository {
  listVisibleProducts(): Promise<Product[]>;
  listCategories(): Promise<Category[]>;
}

/**
 * Modo demonstração: expõe os produtos placeholder para que a vitrine possa
 * ser vista e testada sem banco. Eles continuam marcados como `isDemo` e a
 * interface sempre mostra os avisos de dado ilustrativo.
 */
const demoRepository: CatalogRepository = {
  async listVisibleProducts() {
    // Cores de exemplo: só com CATALOG_DEV_EXAMPLES=1, fora da Vercel (ver dev-examples.ts).
    return devExamplesEnabled() ? withDevExamples(DEMO_PRODUCTS) : DEMO_PRODUCTS;
  },
  async listCategories() {
    return DEMO_CATEGORIES;
  },
};

/**
 * Produto de demonstração do catálogo real (issue #29): aparece na vitrine só
 * para apresentar a loja. O preço que estiver no banco nunca sai daqui (nem
 * para a tela, nem para o assistente, nem para a sacola).
 */
export function toShowcase(product: Product): Product {
  return {
    ...product,
    showcaseOnly: true,
    priceCents: null,
    compareAtPriceCents: null,
    variants: product.variants.map((v) => ({ ...v, priceCents: null })),
  };
}

/**
 * Publicados e reais, mais os de demonstração em rascunho (vitrine de
 * demonstração, issue #29). O RLS do banco decide o que o visitante lê: sem a
 * migração `vitrine_demo`, os de demonstração simplesmente não voltam.
 */
export const VISIBLE_PRODUCTS_FILTER = "and(status.eq.published,is_demo.eq.false),and(status.eq.draft,is_demo.eq.true)";

const supabaseRepository: CatalogRepository = {
  async listVisibleProducts() {
    const supabase = createPublicSupabaseClient();
    const { data, error } = await supabase
      .from("products")
      .select(PUBLIC_PRODUCT_COLUMNS)
      .or(VISIBLE_PRODUCTS_FILTER)
      // Produtos à venda primeiro; os de demonstração depois.
      .order("is_demo", { ascending: true })
      .order("published_at", { ascending: false, nullsFirst: false })
      .limit(500);
    if (error) throw new Error(`Falha ao carregar o catálogo: ${error.message}`);
    return ((data ?? []) as unknown as ProductRow[]).map(mapProduct).map((p) => (p.isDemo ? toShowcase(p) : p));
  },
  async listCategories() {
    const supabase = createPublicSupabaseClient();
    // Sem a migração de SEO das categorias, lê sem as colunas novas.
    const {
      result: { data, error },
    } = await selectCategoriesWithFallback((columns) =>
      supabase.from("categories").select(columns).order("sort_order").order("name"),
    );
    if (error) throw new Error(`Falha ao carregar categorias: ${error.message}`);
    return ((data ?? []) as unknown as CategoryRow[]).map(mapCategory);
  },
};

export function getCatalogRepository(): CatalogRepository {
  return catalogSource() === "demo" ? demoRepository : supabaseRepository;
}
