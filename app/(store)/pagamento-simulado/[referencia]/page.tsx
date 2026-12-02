import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { formatPrice } from "@/lib/catalog/money";
import { paymentConfig } from "@/lib/payments/config";
import { getSimulatedCharge } from "@/lib/payments/service";
import { SimulatedPaymentButtons } from "@/components/orders/simulated-payment-buttons";
import { Notice } from "@/components/ui/notice";
import { Skeleton } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Pagamento de teste", robots: { index: false, follow: false } };

export function generateStaticParams() {
  return [{ referencia: "__teste__" }];
}

/** Página de pagamento do modo simulado (PAYMENT_PROVIDER=simulado). Some em qualquer outro modo. */
export default function SimulatedPaymentPage({ params }: PageProps<"/pagamento-simulado/[referencia]">) {
  return (
    <div className="container-page max-w-xl py-10">
      <Suspense fallback={<Skeleton className="h-64 w-full rounded-2xl" />}>
        <Content params={params} />
      </Suspense>
    </div>
  );
}

async function Content({ params }: Pick<PageProps<"/pagamento-simulado/[referencia]">, "params">) {
  await connection();
  const config = paymentConfig();
  if (config.provider !== "simulado" || !config.online) notFound();
  const { referencia } = await params;
  const charge = await getSimulatedCharge(decodeURIComponent(referencia));
  if (!charge) notFound();
  return (
    <div className="space-y-5">
      <Notice tone="warning" title="Pagamento de TESTE">
        Nenhum dinheiro é cobrado. Esta página só existe no modo simulado, para testar o fluxo do pedido.
      </Notice>
      <div className="rounded-2xl border border-line bg-white p-5">
        <h1 className="text-2xl font-bold">Pedido {charge.orderCode}</h1>
        <p className="mt-1 text-lg">{formatPrice(charge.amountCents)}</p>
        <p className="mt-1 text-sm text-muted">Situação da cobrança: {charge.status}</p>
        <div className="mt-5">
          <SimulatedPaymentButtons reference={decodeURIComponent(referencia)} />
        </div>
      </div>
    </div>
  );
}
