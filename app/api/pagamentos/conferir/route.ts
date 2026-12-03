import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { reconcilePendingCharges } from "@/lib/payments/service";

/**
 * Conferência das cobranças pendentes na API do provedor (Blu): confirma pagamento cujo aviso se perdeu e marca Pix
 * e links vencidos. Também roda junto com /api/avisos (agendador diário da Vercel). Chamada com
 * "Authorization: Bearer <CRON_SECRET>"; sem CRON_SECRET configurado, fica fechada.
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
  try {
    const report = await reconcilePendingCharges({ limit: 100 });
    return NextResponse.json(report, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[pagamento] conferência das pendentes falhou:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Falha na conferência." }, { status: 500 });
  }
}
