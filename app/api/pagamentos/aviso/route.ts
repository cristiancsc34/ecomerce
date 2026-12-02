import { activePaymentProvider } from "@/lib/payments";
import { applyChargeUpdate, reconcilePendingCharges } from "@/lib/payments/service";
import { PaymentConfigError, WebhookAuthError } from "@/lib/payments/types";

const MAX_BODY_BYTES = 64 * 1024;

/**
 * Aviso de pagamento do provedor (webhook). Confere a autenticidade (assinatura ou segredo, e consulta à API do
 * provedor), grava o resultado e, se pago, passa o pedido para "pago" (idempotente: aviso repetido não muda nada).
 * Aviso que não diz qual cobrança foi paga (Pix da Blu) faz o servidor consultar as cobranças pendentes.
 * Fechado (503) enquanto nenhum provedor estiver ligado. Aceita POST e PUT (o aviso de teste da Blu usa PUT).
 */
export async function POST(request: Request) {
  const provider = activePaymentProvider();
  const url = new URL(request.url);
  if (!provider || url.searchParams.get("provedor") !== provider.id) {
    return Response.json({ ok: false, error: "Pagamento online não está ligado para este provedor." }, { status: 503 });
  }
  const rawBody = await request.text();
  if (rawBody.length > MAX_BODY_BYTES) return Response.json({ ok: false }, { status: 413 });

  try {
    const update = await provider.parseWebhook({ rawBody, headers: request.headers, url });
    if (!update) return Response.json({ ok: true, ignorado: true });

    if ("reconcile" in update) {
      const report = await reconcilePendingCharges({ method: update.method, amountCents: update.amountCents, limit: 25 });
      // Nada mudou e houve falha ao consultar: responde erro para o provedor tentar de novo mais tarde.
      if (report.errors > 0 && report.changed === 0) {
        console.error(`[pagamento] aviso do ${provider.id}: conferência das pendentes falhou (${report.errors} erro(s)).`);
        return Response.json({ ok: false }, { status: 500 });
      }
      return Response.json({ ok: true, conferidas: report.checked, confirmadas: report.confirmed });
    }

    const result = await applyChargeUpdate(provider.id, update);
    // Divergência de valor e estorno depois de pago: o aviso foi recebido (200, o provedor não reenvia) e a equipe
    // vê o alerta nas observações internas do pedido.
    if (result === "divergente" || result === "estorno_apos_pago") {
      console.warn(`[pagamento] aviso do ${provider.id} (${update.providerChargeId}): ${result}. Alerta gravado no pedido.`);
    }
    return Response.json({ ok: true, resultado: result });
  } catch (e) {
    if (e instanceof WebhookAuthError) return Response.json({ ok: false }, { status: 401 });
    if (e instanceof PaymentConfigError) return Response.json({ ok: false }, { status: 503 });
    // Falha temporária (API do provedor, banco): responde erro para o provedor tentar de novo.
    console.error(`[pagamento] aviso do ${provider.id} não processado:`, e instanceof Error ? e.message : e);
    return Response.json({ ok: false }, { status: 500 });
  }
}

export const PUT = POST;
