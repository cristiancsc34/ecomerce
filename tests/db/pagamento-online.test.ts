import type { PGlite, Transaction } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { as, createDatabase } from "./helpers";

/**
 * Pagamento online (migração 20261202000200_pagamento_online.sql): só o servidor (service_role) confirma
 * pagamento; o pedido passa de "recebido" para "pago" uma vez só, com o valor certo.
 */

let db: PGlite;

beforeAll(async () => {
  db = await createDatabase({ seed: false });
});

async function asService<T>(fn: (tx: Transaction) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.exec("set local role service_role");
    return fn(tx);
  });
}

async function orderWithCharge(totalCents: number, chargeId: string): Promise<string> {
  const order = await db.query<{ id: string }>(
    "insert into public.orders (customer_name, customer_phone, subtotal_cents, total_cents) values ('Ana Souza', '5544999999999', $1, $1) returning id",
    [totalCents],
  );
  const id = order.rows[0].id;
  await asService((tx) =>
    tx.query("insert into public.payment_charges (order_id, provider, provider_charge_id, amount_cents, checkout_url) values ($1, 'mercadopago', $2, $3, 'https://pagar.exemplo/x')", [
      id,
      chargeId,
      totalCents,
    ]),
  );
  return id;
}

async function confirm(chargeId: string, status: string, amount: number | null) {
  return asService(async (tx) => {
    const r = await tx.query<{ confirm_order_payment: string }>("select public.confirm_order_payment('mercadopago', $1, $2, $3)", [chargeId, status, amount]);
    return r.rows[0].confirm_order_payment;
  });
}

async function orderState(id: string) {
  const r = await db.query<{ status: string; paid_at: string | null }>("select status, paid_at from public.orders where id = $1", [id]);
  const events = await db.query<{ status: string }>("select status from public.order_events where order_id = $1", [id]);
  return { ...r.rows[0], events: events.rows.map((e) => e.status) };
}

describe("confirmação de pagamento pelo provedor", () => {
  it("pago com o valor certo: pedido vira pago, com etapa na linha do tempo, uma vez só", async () => {
    const id = await orderWithCharge(129990, "PED-1-aaaa0001");
    expect(await confirm("PED-1-aaaa0001", "pago", 129990)).toBe("confirmado");
    const state = await orderState(id);
    expect(state.status).toBe("pago");
    expect(state.paid_at).not.toBeNull();
    expect(state.events).toEqual(["pago"]);
    // Aviso repetido não duplica nada.
    expect(await confirm("PED-1-aaaa0001", "pago", 129990)).toBe("ja_pago");
    expect((await orderState(id)).events).toEqual(["pago"]);
    // Aviso atrasado de "pendente" não desfaz.
    expect(await confirm("PED-1-aaaa0001", "pendente", null)).toBe("ja_pago");
  });

  it("valor diferente do pedido não confirma", async () => {
    const id = await orderWithCharge(50000, "PED-2-aaaa0002");
    await expect(confirm("PED-2-aaaa0002", "pago", 100)).rejects.toThrow(/Valor pago diferente/);
    expect((await orderState(id)).status).toBe("recebido");
  });

  it("recusado só registra na cobrança", async () => {
    const id = await orderWithCharge(50000, "PED-3-aaaa0003");
    expect(await confirm("PED-3-aaaa0003", "falhou", null)).toBe("registrado");
    expect((await orderState(id)).status).toBe("recebido");
  });

  it("cobrança desconhecida é erro", async () => {
    await expect(confirm("PED-9-ffffffff", "pago", 100)).rejects.toThrow(/não encontrada/);
  });

  it("visitante e cliente logado não confirmam nem leem cobranças", async () => {
    await expect(as(db, "anon", (tx) => tx.query("select public.confirm_order_payment('mercadopago', 'x', 'pago', 1)"))).rejects.toThrow(/permission denied/);
    await expect(as(db, "outsider", (tx) => tx.query("select public.confirm_order_payment('mercadopago', 'x', 'pago', 1)"))).rejects.toThrow(/permission denied/);
    await expect(as(db, "anon", (tx) => tx.query("select * from public.payment_charges"))).rejects.toThrow(/permission denied/);
    const outsider = await as(db, "outsider", (tx) => tx.query("select * from public.payment_charges"));
    expect(outsider.rows).toEqual([]);
  });

  it("a equipe lê as cobranças no painel", async () => {
    const staff = await as(db, "editor", (tx) => tx.query("select provider_charge_id from public.payment_charges"));
    expect(staff.rows.length).toBeGreaterThan(0);
  });
});
