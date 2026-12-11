import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { imageMedia, model3d } from "@/lib/catalog/product-helpers";
import { getCategoriesWithProducts, getVisibleProducts } from "@/lib/catalog/queries";
import type { Product } from "@/lib/catalog/types";
import { CategoryBanners, categoryHighlights, CategoryStories } from "@/components/catalog/category-highlights";
import { ProductSection, ProductSectionSkeleton } from "@/components/catalog/product-section";
import { buttonClasses } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/misc";
import { JsonLd } from "@/components/seo/json-ld";
import { brand } from "@/config/brand";
import { isDemoMode, siteUrl } from "@/config/site";
import { organizationJsonLd, websiteJsonLd } from "@/lib/seo/structured-data";

export const metadata: Metadata = {
  title: { absolute: `${brand.name} — ${brand.slogan} ${brand.tagline}.` },
  description: brand.description,
  alternates: { canonical: "/" },
};

/**
 * Página de venda: banner de destaque, destaques das categorias (como no Instagram), vitrine com 2 produtos por linha
 * no celular e banners das coleções. Tudo sai do catálogo publicado: categoria sem produto não aparece. Nada de desconto, avaliação ou "mais vendido" inventado.
 */
export default function HomePage() {
  return (
    <div className="mx-auto w-full max-w-[80rem] space-y-3 px-2 pt-2 sm:space-y-5 sm:px-6 sm:pt-6 lg:px-8">
      {isDemoMode() ? null : (
        <>
          <JsonLd data={organizationJsonLd(siteUrl())} />
          <JsonLd data={websiteJsonLd(siteUrl())} />
        </>
      )}
      <Suspense fallback={<HomeSkeleton />}>
        <HomeContent />
      </Suspense>
    </div>
  );
}

async function HomeContent() {
  // Montada a cada visita (os dados vêm do cache): publicar/despublicar aparece na hora.
  await connection();
  const [products, categories] = await Promise.all([getVisibleProducts(), getCategoriesWithProducts()]);
  const highlights = categoryHighlights(categories, products);
  const featured = products.find((p) => model3d(p)) ?? products[0] ?? null;

  return (
    <>
      <Hero product={featured} />
      <CategoryStories items={highlights} />
      <div id="produtos" className="scroll-mt-20">
        <ProductSection
          id="produtos-titulo"
          title="Escolha o seu"
          products={products}
          priorityCount={2}
          empty={{
            title: "Catálogo em preparação",
            text: "Os produtos aparecem aqui assim que forem publicados.",
          }}
        />
      </div>
      <CategoryBanners items={highlights} />
    </>
  );
}

/** Foto de destaque do banner: a vista ¾ (a mais vendedora), senão a principal. */
function heroImage(product: Product) {
  const images = imageMedia(product);
  return images.find((m) => m.url.includes("tres-quartos")) ?? images[1] ?? images[0] ?? null;
}

function Hero({ product }: { product: Product | null }) {
  const image = product ? heroImage(product) : null;
  return (
    <section
      aria-labelledby="destaque-titulo"
      // Mesmo degradê das fotos de catálogo: a foto se funde ao banner, sem emenda.
      className={`grid items-center overflow-hidden rounded-xl bg-gradient-to-b from-[#F9F5EF] to-[#EFE7DB] ${
        image ? "grid-cols-[minmax(0,1fr)_48%] sm:grid-cols-[minmax(0,1fr)_42%]" : "grid-cols-1"
      }`}
    >
      <div className={image ? "py-4 pl-4 pr-1 sm:py-10 sm:pl-10 lg:pl-14" : "px-4 py-8 sm:px-10 sm:py-14 lg:px-14"}>
        <p className="text-xs font-bold uppercase tracking-wider text-air-blue-ink sm:text-sm">{brand.tagline}</p>
        <h1
          id="destaque-titulo"
          className="mt-1.5 text-[1.375rem] font-bold leading-tight text-deep-fjord sm:text-4xl lg:text-5xl"
        >
          Móveis com conforto e estilo para a sua casa
        </h1>
        <p className="mt-2 text-sm text-ink/80 sm:mt-4 sm:text-lg">
          Veja cada peça de todos os ângulos e gire em 3D antes de escolher.
        </p>
        <a
          href="#produtos"
          className={buttonClasses({
            size: "md",
            className: "mt-3 sm:mt-6 sm:min-h-12 sm:px-7 sm:text-base",
          })}
        >
          Ver produtos
        </a>
      </div>
      {image && product ? (
        <div className="relative aspect-square">
          <Link href={`/produtos/${product.slug}`} tabIndex={-1} aria-hidden="true">
            <Image
              src={image.url}
              alt=""
              fill
              priority
              sizes="(min-width: 1280px) 560px, 45vw"
              className="object-cover object-center"
            />
          </Link>
        </div>
      ) : null}
    </section>
  );
}

function HomeSkeleton() {
  return (
    <div className="space-y-3 sm:space-y-5" aria-busy="true" aria-label="Carregando a loja">
      <Skeleton className="aspect-[2/1] rounded-xl sm:aspect-[3/1]" />
      <ProductSectionSkeleton />
    </div>
  );
}
