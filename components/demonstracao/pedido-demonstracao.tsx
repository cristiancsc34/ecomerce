"use client";

import { useMemo, useSyncExternalStore } from "react";
import {
  advanceDemoOrder,
  clearDemoOrder,
  DEMO_ORDER_EVENT,
  demoTracking,
  nextDemoStep,
  parseDemoOrder,
  readDemoOrderRaw,
  saveDemoOrder,
  type DemoOrder,
} from "@/lib/demonstracao/pedido";
import { STATUS_LABEL, type DeliveryMethod, type OrderStatus } from "@/lib/orders/status";
import { PAYMENT_METHOD_LABELS, type SitePaymentMethod } from "@/lib/validation/checkout";
import { OrderView } from "@/components/orders/order-tracking-view";
import { Button, ButtonLink } from "@/components/ui/button";
import { BoxIcon, CheckIcon, TagIcon, TruckIcon } from "@/components/ui/icons";
import { Skeleton } from "@/components/ui/misc";
import { Notice } from "@/components/ui/notice";

/**
 * PÁGINA DO PEDIDO DE DEMONSTRAÇÃO (vitrine temporária, ver config/demonstracao.ts).
 *
 * Mostra a mesma página "Acompanhar pedido" do cliente, sem valores, e um painel de simulação com o que a loja faz em
 * cada etapa: pagamento, preparação, entrega. Tudo neste navegador: nada vai para a loja.
 */

function subscribe(onChange: () => void) {
  window.addEventListener(DEMO_ORDER_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(DEMO_ORDER_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** Como o pagamento online vai funcionar para cada forma (o desenho de lib/payments, ainda sem o banco ligado). */
const PAYMENT_TEXT: Record<SitePaymentMethod, string> = {
  pix: "Com o pagamento online ligado, aqui aparecem o QR Code e o código Pix copia e cola, já com o valor do pedido. A pessoa paga no app do banco e o pedido é confirmado sozinho.",
  cartao:
    "Com o pagamento online ligado, aqui abre a página segura do banco para digitar o cartão. Os dados do cartão não passam pela loja, e o pedido é confirmado sozinho.",
  boleto:
    "Com o pagamento online ligado, aqui aparecem a linha digitável e o PDF do boleto. O pedido é confirmado quando o banco avisa que o boleto foi pago.",
};

/** O que a equipe faz no painel para chegar à etapa (só o processo; nenhum prazo nem data). */
function stepHint(to: OrderStatus, method: DeliveryMethod): string {
  switch (to) {
    case "em_preparacao":
      return "Com o pagamento confirmado, a equipe separa e embala o pedido.";
    case "enviado":
      return method === "transportadora"
        ? "A equipe entrega o pedido à transportadora e informa o código de rastreio, que aparece nesta página com o botão de rastrear (na demonstração, sem código)."
        : "A equipe combina a data e o período da entrega, que aparecem em destaque nesta página (na demonstração, sem data).";
    case "saiu_para_entrega":
      return "No dia combinado, a equipe marca a saída para entrega.";
    case "entregue":
      return method === "retirada" ? "O cliente busca o pedido na loja e a equipe marca como retirado." : "O pedido chega e a equipe marca como entregue.";
    default:
      return "";
  }
}

export function DemoOrderPage({ productSlug }: { productSlug: string | null }) {
  // null no servidor e na hidratação; "" quando esta aba não tem pedido de demonstração.
  const raw = useSyncExternalStore<string | null>(subscribe, readDemoOrderRaw, () => null);
  const order = useMemo(() => (raw ? parseDemoOrder(raw) : null), [raw]);

  if (raw === null) return <Skeleton className="mt-6 h-96 w-full rounded-2xl" />;

  if (!order) {
    return (
      <div className="mx-auto mt-6 max-w-xl rounded-2xl border border-line bg-white p-4 sm:p-6">
        <h1 className="text-2xl font-bold">Pedido de demonstração</h1>
        <p className="mt-2 text-ink">
          Nenhum pedido de demonstração aberto neste navegador. Para ver a compra funcionando, escolha a poltrona, ponha na
          sacola e finalize: nada é cobrado e nenhum pedido é registrado.
        </p>
        {productSlug ? (
          <ButtonLink href={`/produtos/${productSlug}`} className="mt-4">
            Testar a compra
          </ButtonLink>
        ) : null}
      </div>
    );
  }

  return (
    <div className="mt-4 space-y-4">
      <Notice tone="demo" title="Demonstração">
        Esta é a página que o cliente vê depois de comprar. Nada foi registrado na loja e nada foi cobrado. Use o painel de
        simulação para ver o que acontece em cada etapa.
      </Notice>
      <SimulationPanel order={order} productSlug={productSlug} />
      <OrderView order={demoTracking(order)} token="demonstracao" isNew={order.status === "recebido"} demo />
    </div>
  );
}

function SimulationPanel({ order, productSlug }: { order: DemoOrder; productSlug: string | null }) {
  const next = nextDemoStep(order);
  const advance = () => saveDemoOrder(advanceDemoOrder(order));
  const restart = () => clearDemoOrder();

  return (
    <section
      aria-labelledby="simulacao-titulo"
      className="rounded-2xl border-2 border-dashed border-warm-coral bg-white p-4 sm:p-6"
      data-testid="simulacao"
    >
      <p className="text-xs font-bold uppercase tracking-wider text-air-blue-ink">Simulação da loja</p>
      <p role="status" className="sr-only">
        Etapa atual: {STATUS_LABEL[order.status]}
      </p>

      {order.status === "recebido" ? (
        <>
          <h2 id="simulacao-titulo" className="mt-1 flex items-center gap-2 text-xl font-bold text-deep-fjord">
            <TagIcon className="h-5 w-5 shrink-0" /> Pagamento por {PAYMENT_METHOD_LABELS[order.paymentMethod].toLowerCase()}
          </h2>
          <p className="mt-2 max-w-prose text-[0.9375rem] text-ink">{PAYMENT_TEXT[order.paymentMethod]}</p>
          <p className="mt-2 max-w-prose text-sm text-muted">
            Hoje, enquanto o pagamento online não está ligado, a loja envia a cobrança pelo WhatsApp e confirma no painel.
          </p>
          <Button className="mt-4" onClick={advance}>
            <CheckIcon className="h-5 w-5" /> Simular pagamento aprovado
          </Button>
        </>
      ) : next ? (
        <>
          <h2 id="simulacao-titulo" className="mt-1 flex items-center gap-2 text-xl font-bold text-deep-fjord">
            {next.to === "em_preparacao" ? <BoxIcon className="h-5 w-5 shrink-0" /> : <TruckIcon className="h-5 w-5 shrink-0" />}
            Próxima etapa: {STATUS_LABEL[next.to].toLowerCase()}
          </h2>
          <p className="mt-2 max-w-prose text-[0.9375rem] text-ink">{stepHint(next.to, order.deliveryMethod)}</p>
          <p className="mt-2 max-w-prose text-sm text-muted">
            No painel, é o botão “{next.label}”. A página do cliente atualiza na hora, e a loja avisa pelo WhatsApp com a
            mensagem pronta.
          </p>
          <Button className="mt-4" onClick={advance}>
            Simular: {next.label}
          </Button>
        </>
      ) : (
        <>
          <h2 id="simulacao-titulo" className="mt-1 flex items-center gap-2 text-xl font-bold text-deep-fjord">
            <CheckIcon className="h-5 w-5 shrink-0" /> Fim da demonstração
          </h2>
          <p className="mt-2 max-w-prose text-[0.9375rem] text-ink">
            É assim que o cliente acompanha a compra, do pedido à entrega. Quando os produtos de verdade entrarem, o pedido
            vai para o painel e cada etapa é feita pela equipe.
          </p>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            {productSlug ? (
              <ButtonLink href={`/produtos/${productSlug}`} onClick={restart}>
                Testar de novo
              </ButtonLink>
            ) : null}
            <ButtonLink href="/" variant="secondary">
              Voltar para a loja
            </ButtonLink>
          </div>
        </>
      )}
    </section>
  );
}
