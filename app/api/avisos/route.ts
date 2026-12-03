import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { processOrderNotifications } from "@/lib/notifications/order-dispatch";
import { reconcilePendingCharges } from "@/lib/payments/service";

/**
 * Envia os avisos de pedido que estão na fila (novas tentativas incluídas). Chamada pelo agendador da Vercel
 * (vercel.json → crons) com "Authorization: Bearer <CRON_SECRET>". Sem CRON_SECRET configurado, fica fechada.
 * Antes, confere na API do provedor de pagamento (Blu) as cobranças pendentes: pagamento cujo aviso se perdeu vira
 * "pago" e o aviso ao cliente sai nesta mesma rodada. Sem provedor com consulta, não faz nada.
 */
function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function GET(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  let pagamentos: Awaited<ReturnType<typeof reconcilePendingCharges>> | { erro: true } | undefined;
  try {
    pagamentos = await reconcilePendingCharges({ limit: 100 });
  } catch (e) {
    // A conferência é melhor esforço: nunca impede os avisos.
    console.error("[pagamento] conferência das pendentes falhou:", e instanceof Error ? e.message : e);
    pagamentos = { erro: true };
  }
  const result = await processOrderNotifications({ limit: 50 });
  return NextResponse.json({ ...result, pagamentos }, { headers: { "Cache-Control": "no-store" } });
}
