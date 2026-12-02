import { formatPrice } from "@/lib/catalog/money";
import { fromPriceCents, hasPriceRange } from "@/lib/catalog/product-helpers";
import type { Product } from "@/lib/catalog/types";

/** Texto exibido enquanto o produto não tem preço confirmado (nunca inventar um). */
export const NO_PRICE_LABEL = "Preço em breve";

/** Vitrine de demonstração (issue #29): no lugar do preço, na ficha. */
export const SHOWCASE_MESSAGE = "Produto de demonstração, ainda não está à venda";
/** Versão curta, nos cards da vitrine e na barra do celular. */
export const SHOWCASE_SHORT_LABEL = "Ainda não está à venda";

/** Preço "a partir de" para listagens. Nunca exibe desconto sem preço "de" legítimo. */
export function ProductPrice({
  product,
  size = "md",
}: {
  product: Pick<Product, "priceCents" | "variants" | "compareAtPriceCents" | "isDemo" | "showcaseOnly">;
  size?: "md" | "lg";
}) {
  if (product.showcaseOnly) {
    return <p className="text-sm font-semibold text-muted">{SHOWCASE_SHORT_LABEL}</p>;
  }
  const from = fromPriceCents(product);
  if (from === null) {
    return <p className="text-sm font-semibold text-muted">{NO_PRICE_LABEL}</p>;
  }
  const range = hasPriceRange(product);
  const showCompare =
    !range && product.compareAtPriceCents !== null && product.priceCents !== null && product.compareAtPriceCents > product.priceCents;

  return (
    <p className={size === "lg" ? "text-2xl font-bold text-air-blue-ink" : "text-base font-bold text-air-blue-ink"}>
      {range ? <span className="mr-1 text-xs font-medium text-muted">a partir de</span> : null}
      {formatPrice(from)}
      {showCompare ? (
        <span className="ml-1.5 text-xs font-medium text-muted line-through">
          <span className="sr-only">Preço anterior: </span>
          {formatPrice(product.compareAtPriceCents!)}
        </span>
      ) : null}
    </p>
  );
}
