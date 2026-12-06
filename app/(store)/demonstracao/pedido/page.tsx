import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PRODUTOS_DA_VITRINE, vitrineDemonstracaoLigada } from "@/config/demonstracao";
import { DemoOrderPage } from "@/components/demonstracao/pedido-demonstracao";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";

export const metadata: Metadata = {
  title: "Pedido de demonstração",
  // Página da vitrine de demonstração (temporária): nunca indexar.
  robots: { index: false, follow: false },
};

/**
 * Pedido da compra de demonstração (config/demonstracao.ts). O pedido fica só no navegador; com a vitrine desligada,
 * a página responde "não encontrada".
 */
export default function DemoOrderRoute() {
  if (!vitrineDemonstracaoLigada()) notFound();
  return (
    <div className="container-page py-8 sm:py-10">
      <Breadcrumbs items={[{ label: "Início", href: "/" }, { label: "Pedido de demonstração" }]} />
      <DemoOrderPage productSlug={PRODUTOS_DA_VITRINE[0] ?? null} />
    </div>
  );
}
