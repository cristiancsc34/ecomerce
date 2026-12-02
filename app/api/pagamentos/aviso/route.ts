import { activePaymentProvider } from "@/lib/payments";
import { applyChargeUpdate, reconcilePendingCharges } from "@/lib/payments/service";
import { ChargeNotFoundError, PaymentConfigError, WebhookAuthError } from "@/lib/payments/types";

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
      // O pagamento do aviso não foi achado e alguma consulta falhou (pode ter sido a dele): responde erro para o
      // provedor tentar de novo mais tarde. Cobranças que venceram nesta conferência não contam como "achado".
      if (report.confirmed === 0 && report.errors > 0) {
        console.error(`[pagamento] aviso do ${provider.id}: conferência das pendentes falhou (${report.errors} erro(s)).`);
        return Response.json({ ok: false }, { status: 500 });
      }
      if (report.confirmed === 0) {
        // Pix que não é de pedido do site (cobrado à mão no portal) ou pagamento ainda não visível na consulta: a
        // página do pedido e a conferência diária pegam o atraso.
        console.warn(`[pagamento] aviso do ${provider.id}: nenhuma cobrança pendente do site aparece como paga (${report.checked} conferida(s)).`);
      }
      return Response.json({ ok: true, conferidas: report.checked, confirmadas: report.confirmed });
    }

    let result: string;
    try {
      result = await applyChargeUpdate(provider.id, update);
    } catch (e) {
      // Cobrança que o site não registrou (link criado à mão no portal do provedor): nada a fazer, sem reenvio.
      if (e instanceof ChargeNotFoundError) return Response.json({ ok: true, ignorado: true });
      throw e;
    }
    // Divergência de valor, estorno depois de pago e pagamento em dobro: o aviso foi recebido (200, o provedor não
    // reenvia) e a equipe vê o alerta nas observações internas do pedido.
    if (result === "divergente" || result === "estorno_apos_pago" || result === "pago_duplicado") {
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
