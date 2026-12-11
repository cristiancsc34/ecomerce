import Image from "next/image";
import Link from "next/link";
import { imageMedia } from "@/lib/catalog/product-helpers";
import type { Category, Product } from "@/lib/catalog/types";

/** Categoria com produtos publicados e a foto real que a representa (a ¾ do primeiro produto, senão a principal). */
export type CategoryHighlight = { slug: string; name: string; count: number; image: { url: string; alt: string } | null };

export function categoryHighlights(categories: Pick<Category, "slug" | "name">[], products: Product[]): CategoryHighlight[] {
  return categories
    .map((c) => {
      const items = products.filter((p) => p.category?.slug === c.slug);
      const cover = items
        .map((p) => {
          const imgs = imageMedia(p).filter((m) => !m.isIllustrative || p.isDemo);
          return imgs.find((m) => m.url.includes("tres-quartos")) ?? imgs[0] ?? null;
        })
        .find(Boolean);
      return {
        slug: c.slug,
        name: c.name,
        count: items.length,
        image: cover ? { url: cover.url, alt: cover.altText || c.name } : null,
      };
    })
    .filter((c) => c.count > 0);
}

/**
 * Destaques das categorias em círculos, como os destaques do Instagram: um toque leva direto aos produtos.
 * Só aparecem categorias com produto publicado (nada de categoria vazia ou foto de exemplo).
 */
export function CategoryStories({ items }: { items: CategoryHighlight[] }) {
  if (!items.length) return null;
  return (
    <nav aria-label="Categorias em destaque" className="py-1 sm:py-2">
      <ul className="flex gap-3 overflow-x-auto px-1 pb-1 [scrollbar-width:none] sm:gap-5">
        {items.map((c) => (
          <li key={c.slug} className="shrink-0">
            <Link
              href={`/categorias/${c.slug}`}
              className="group flex w-[4.75rem] flex-col items-center gap-1.5 rounded-xl p-1 text-center sm:w-24"
            >
              <span className="rounded-full bg-gradient-to-tr from-[#F08A5D] via-[#F5C7AD] to-air-blue p-[3px] transition-transform duration-200 group-hover:scale-105 motion-reduce:transition-none">
                <span className="block rounded-full bg-white p-[2px]">
                  <span className="relative block h-16 w-16 overflow-hidden rounded-full bg-pale-blue sm:h-20 sm:w-20">
                    {c.image ? (
                      <Image src={c.image.url} alt="" fill sizes="80px" className="object-cover" />
                    ) : null}
                  </span>
                </span>
              </span>
              <span className="line-clamp-2 text-xs font-semibold leading-tight text-ink sm:text-sm">{c.name}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/**
 * Banners das categorias: foto real grande, nome da categoria e o botão que leva aos produtos.
 * Sem promoção, desconto ou número inventado: só o que existe no catálogo.
 */
export function CategoryBanners({ items }: { items: CategoryHighlight[] }) {
  const withImage = items.filter((c) => c.image);
  if (!withImage.length) return null;
  return (
    <section aria-label="Coleções" className={`grid gap-2 sm:gap-4 ${withImage.length > 1 ? "sm:grid-cols-2" : ""}`}>
      {withImage.map((c, i) => (
        <Link
          key={c.slug}
          href={`/categorias/${c.slug}`}
          className={`group relative grid min-h-44 grid-cols-[minmax(0,1fr)_45%] items-center overflow-hidden rounded-xl sm:min-h-56 ${
            i % 2 ? "bg-deep-fjord text-white" : "bg-gradient-to-br from-[#FBE3D6] to-[#F6FAFC] text-deep-fjord"
          }`}
        >
          <span className="p-4 sm:p-7">
            <span className={`block text-xs font-bold uppercase tracking-wider ${i % 2 ? "text-[#F5C7AD]" : "text-[#B2532A]"}`}>
              Coleção
            </span>
            <span className="mt-1 block text-xl font-bold leading-tight sm:text-3xl">{c.name}</span>
            <span
              className={`mt-3 inline-flex min-h-11 items-center rounded-full px-5 text-sm font-semibold sm:text-base ${
                i % 2 ? "bg-white text-deep-fjord" : "bg-deep-fjord text-white"
              }`}
            >
              Ver {c.count === 1 ? "o produto" : `os ${c.count} produtos`}
            </span>
          </span>
          <span className="relative h-full min-h-44 sm:min-h-56">
            <Image
              src={c.image!.url}
              alt={c.image!.alt}
              fill
              sizes="(min-width: 640px) 25vw, 45vw"
              className="object-cover transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none"
            />
          </span>
        </Link>
      ))}
    </section>
  );
}
