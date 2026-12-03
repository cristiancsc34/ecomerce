"use client";

import { useState } from "react";
import { startPaymentAction } from "@/lib/orders/payment-actions";
import { Button } from "@/components/ui/button";

/** "Pagar agora": abre a página segura do provedor (Pix, cartão ou boleto). */
export function PayNowButton({ code, token, totalLabel }: { code: string; token: string; totalLabel: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pay() {
    setBusy(true);
    setError(null);
    const result = await startPaymentAction(code, token);
    if (!result.ok) {
      setBusy(false);
      return setError(result.error);
    }
    window.location.assign(result.checkoutUrl);
  }

  return (
    <div className="space-y-2" data-testid="pagar-agora">
      <Button size="lg" onClick={pay} loading={busy} loadingLabel="Abrindo o pagamento…" className="w-full sm:w-auto">
        Pagar agora ({totalLabel})
      </Button>
      <p className="text-sm text-muted">Pix, cartão ou boleto, na página segura de pagamento. O pedido é confirmado assim que o pagamento cair.</p>
      {error ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
