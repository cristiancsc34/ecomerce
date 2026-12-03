"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { simulatePaymentAction } from "@/lib/orders/payment-actions";
import { Button } from "@/components/ui/button";

export function SimulatedPaymentButtons({ reference }: { reference: string }) {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(outcome: "pago" | "falhou") {
    setBusy(true);
    const r = await simulatePaymentAction(reference, outcome);
    setBusy(false);
    setMessage(r.ok ? (outcome === "pago" ? "Pagamento de teste aprovado. Volte à página do pedido." : "Pagamento de teste recusado.") : (r.error ?? "Erro."));
    router.refresh();
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => run("pago")} disabled={busy}>
          Aprovar pagamento de teste
        </Button>
        <Button variant="secondary" onClick={() => run("falhou")} disabled={busy}>
          Recusar
        </Button>
      </div>
      {message ? (
        <p role="status" className="text-sm font-medium">
          {message}
        </p>
      ) : null}
    </div>
  );
}
