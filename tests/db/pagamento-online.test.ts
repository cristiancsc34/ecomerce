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

async function chargeStatus(chargeId: string) {
  return (await db.query<{ status: string }>("select status from public.payment_charges where provider_charge_id = $1", [chargeId])).rows[0].status;
}

async function orderState(id: string) {
  const r = await db.query<{ status: string; paid_at: string | null; internal_notes: string | null }>(
    "select status, paid_at, internal_notes from public.orders where id = $1",
    [id],
  );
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

  it("valor diferente do pedido não confirma, não dá erro (sem reenvio do provedor) e avisa a equipe uma vez", async () => {
    const id = await orderWithCharge(50000, "PED-2-aaaa0002");
    expect(await confirm("PED-2-aaaa0002", "pago", 100)).toBe("divergente");
    let state = await orderState(id);
    expect(state.status).toBe("recebido");
    expect(state.events).toEqual([]);
    expect(state.internal_notes).toMatch(/valor \(100 centavos\) diferente do pedido \(50000 centavos\)/);
    expect(await chargeStatus("PED-2-aaaa0002")).toBe("divergente");
    // Repetido: não duplica o alerta.
    expect(await confirm("PED-2-aaaa0002", "pago", 100)).toBe("divergente");
    state = await orderState(id);
    expect(state.internal_notes!.match(/diferente do pedido/g)).toHaveLength(1);
    // Aviso certo depois confirma normalmente.
    expect(await confirm("PED-2-aaaa0002", "pago", 50000)).toBe("confirmado");
    expect((await orderState(id)).status).toBe("pago");
  });

  it("estorno depois de pago: marca a cobrança e avisa a equipe, sem mexer no pedido", async () => {
    const id = await orderWithCharge(70000, "PED-4-aaaa0004");
    await db.query("update public.orders set internal_notes = 'Cliente pediu entrega à tarde.' where id = $1", [id]);
    expect(await confirm("PED-4-aaaa0004", "pago", 70000)).toBe("confirmado");
    expect(await confirm("PED-4-aaaa0004", "estornado", null)).toBe("estorno_apos_pago");
    const state = await orderState(id);
    expect(state.status).toBe("pago");
    expect(state.internal_notes).toMatch(/^Cliente pediu entrega à tarde\.\n\[Pagamento .*ESTORNO da cobrança PED-4-aaaa0004/);
    expect(await chargeStatus("PED-4-aaaa0004")).toBe("estornado");
    // Repetido: só registra, sem novo alerta.
    expect(await confirm("PED-4-aaaa0004", "estornado", null)).toBe("registrado");
    expect((await orderState(id)).internal_notes!.match(/ESTORNO/g)).toHaveLength(1);
  });

  it("falhou ou expirado depois de pago não desfaz", async () => {
    const id = await orderWithCharge(30000, "PED-5-aaaa0005");
    expect(await confirm("PED-5-aaaa0005", "pago", 30000)).toBe("confirmado");
    expect(await confirm("PED-5-aaaa0005", "falhou", null)).toBe("ja_pago");
    expect(await confirm("PED-5-aaaa0005", "expirado", null)).toBe("ja_pago");
    expect(await confirm("PED-5-aaaa0005", "pago", 1)).toBe("ja_pago");
    expect(await chargeStatus("PED-5-aaaa0005")).toBe("pago");
    expect((await orderState(id)).internal_notes).toBeNull();
  });

  it("segundo pagamento do mesmo pedido (ou de pedido cancelado) marca a cobrança e avisa a equipe", async () => {
    const id = await orderWithCharge(40000, "PED-6-aaaa0006");
    await asService((tx) =>
      tx.query("insert into public.payment_charges (order_id, provider, provider_charge_id, amount_cents, checkout_url) values ($1, 'mercadopago', 'PED-6-bbbb0006', 40000, 'https://pagar.exemplo/y')", [id]),
    );
    expect(await confirm("PED-6-aaaa0006", "pago", 40000)).toBe("confirmado");
    expect(await confirm("PED-6-bbbb0006", "pago", 40000)).toBe("pago_duplicado");
    let state = await orderState(id);
    expect(state.status).toBe("pago");
    expect(state.events).toEqual(["pago"]);
    expect(state.internal_notes).toMatch(/cobrança PED-6-bbbb0006 \(40000 centavos\), mas o pedido já estava "pago"/);
    expect(await chargeStatus("PED-6-bbbb0006")).toBe("pago");
    // Aviso repetido da segunda cobrança: não duplica o alerta.
    expect(await confirm("PED-6-bbbb0006", "pago", 40000)).toBe("ja_pago");
    state = await orderState(id);
    expect(state.internal_notes!.match(/Pagamento em dobro/g)).toHaveLength(1);

    const cancelled = await orderWithCharge(20000, "PED-7-aaaa0007");
    await db.query("update public.orders set status = 'cancelado' where id = $1", [cancelled]);
    expect(await confirm("PED-7-aaaa0007", "pago", 20000)).toBe("pago_duplicado");
    expect((await orderState(cancelled)).status).toBe("cancelado");
    expect((await orderState(cancelled)).internal_notes).toMatch(/já estava "cancelado"/);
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
