import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

/**
 * Pagamento pela Blu na página do pedido, contra o Supabase local e a Blu falsa (tests/e2e-supabase/blu-falso.mjs):
 * Pix pago (com a página aberta), retomada do mesmo Pix ao recarregar, cartão pelo link de pagamento, aviso da Blu
 * (segredo errado e certo), Pix vencido e valor pago diferente do pedido.
 */

const BLU_FALSO_DIR = path.join(tmpdir(), "blu-falso");
const BLU_WEBHOOK_SECRET = "segredo-e2e-blu-com-mais-de-24-caracteres";
const TOTAL = 100_000;
const unique = Date.now().toString(36);

const service = () =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

type Order = { id: string; code: string; token: string };

async function newOrder(label: string): Promise<Order> {
  const { data, error } = await service()
    .from("orders")
    .insert({
      source: "site",
      customer_name: `Pagamento E2E ${label} ${unique}`,
      customer_phone: "5548987654321",
      delivery_method: "retirada",
      subtotal_cents: TOTAL,
      total_cents: TOTAL,
      payment_method: "pix",
    })
    .select("id,code,public_token")
    .single();
  if (error) throw error;
  return { id: data.id as string, code: data.code as string, token: data.public_token as string };
}

async function charges(order: Order) {
  const { data, error } = await service().from("payment_charges").select("provider_charge_id,status,amount_cents").eq("order_id", order.id).order("created_at");
  if (error) throw error;
  return data as { provider_charge_id: string; status: string; amount_cents: number }[];
}

async function orderStatus(order: Order) {
  const { data } = await service().from("orders").select("status").eq("id", order.id).single();
  return data?.status as string;
}

/** Marca na Blu falsa: "pago" (com o valor pago, opcional) ou "vencido". */
function blu(flag: "pago" | "vencido", providerChargeId: string, value = "") {
  mkdirSync(BLU_FALSO_DIR, { recursive: true });
  writeFileSync(path.join(BLU_FALSO_DIR, `${flag}-${providerChargeId.split(":")[1]}`), value);
}

const open = (page: Page, order: Order) => page.goto(`/pedido/${order.code}?t=${order.token}`);
const payment = (page: Page) => page.getByTestId("pagamento");

// Cobranças pendentes que sobraram de outra execução (a Blu falsa recomeça vazia a cada execução): saem do caminho
// para não entrarem na conferência do aviso de Pix.
test.beforeAll(async () => {
  await service().from("payment_charges").update({ status: "expirado" }).eq("provider", "blu").eq("status", "pendente");
});

test.afterAll(async () => {
  await service().from("orders").delete().like("customer_name", `Pagamento E2E %${unique}`);
});

test.describe("celular", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("Pix: copia e cola em destaque, mesmo Pix ao recarregar e confirmação sozinha quando cai", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const order = await newOrder("pix");
    await open(page, order);
    await expect(payment(page).getByRole("heading", { name: "Como você prefere pagar R$ 1.000,00?" })).toBeVisible();
    await page.getByTestId("forma-pix").click();

    await expect(payment(page).getByRole("heading", { name: "Pague R$ 1.000,00 com Pix" })).toBeFocused();
    const code = await page.getByTestId("pix-copia-e-cola").inputValue();
    expect(code).toMatch(/^000201/);
    await expect(page.getByTestId("pix-qrcode")).toBeVisible();
    // No celular, o botão de copiar vem antes do QR Code.
    const copyBox = await page.getByTestId("copiar-pix").boundingBox();
    const qrBox = await page.getByTestId("pix-qrcode").boundingBox();
    expect(copyBox!.y).toBeLessThan(qrBox!.y);
    await page.getByTestId("copiar-pix").click();
    await expect(page.getByTestId("copiar-pix")).toHaveText(/Código copiado!/);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(code);

    // Voltar depois encontra o mesmo Pix (nenhuma cobrança nova).
    await page.reload();
    await expect(page.getByTestId("pix-copia-e-cola")).toHaveValue(code);
    expect(await charges(order)).toHaveLength(1);

    const [charge] = await charges(order);
    expect(charge).toMatchObject({ status: "pendente", amount_cents: TOTAL });
    blu("pago", charge.provider_charge_id);
    await expect(payment(page).getByRole("heading", { name: "Pagamento confirmado!" })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("heading", { level: 1, name: "Pagamento confirmado" })).toBeVisible({ timeout: 10_000 });
    expect(await orderStatus(order)).toBe("pago");
    expect((await charges(order))[0].status).toBe("pago");
  });

  test("cartão: página segura da Blu em outra aba e a página do pedido confirma ao voltar", async ({ page }) => {
    const order = await newOrder("cartao");
    await open(page, order);
    await page.getByTestId("forma-cartao").click();
    await expect(payment(page).getByRole("heading", { name: "Pague R$ 1.000,00 com cartão" })).toBeVisible();
    const link = page.getByTestId("abrir-pagina-pagamento");
    await expect(link).toHaveAttribute("href", /^https:\/\/checkout-falso\.blu\.com\.br\//);
    await expect(link).toHaveAttribute("target", "_blank");

    const [charge] = await charges(order);
    expect(charge.provider_charge_id).toMatch(/^link:/);
    blu("pago", charge.provider_charge_id);
    await page.getByRole("button", { name: "Já paguei" }).click();
    await expect(payment(page).getByRole("heading", { name: "Pagamento confirmado!" })).toBeVisible({ timeout: 15_000 });
    expect(await orderStatus(order)).toBe("pago");
  });

  test("Pix vencido: a página pede um novo código e gera outro", async ({ page }) => {
    const order = await newOrder("vencido");
    await open(page, order);
    await page.getByTestId("forma-pix").click();
    const first = await page.getByTestId("pix-copia-e-cola").inputValue();
    blu("vencido", (await charges(order))[0].provider_charge_id);
    await page.getByRole("button", { name: "Já paguei" }).click();
    await expect(page.getByText("O código Pix anterior venceu. Gere um novo abaixo.")).toBeVisible({ timeout: 15_000 });
    await page.getByTestId("forma-pix").click();
    await expect(page.getByTestId("pix-copia-e-cola")).not.toHaveValue(first);
    const list = await charges(order);
    expect(list.map((c) => c.status)).toEqual(["expirado", "pendente"]);
    expect(await orderStatus(order)).toBe("recebido");
  });

  test("valor pago diferente do pedido: não confirma, a página pede para não pagar de novo", async ({ page }) => {
    const order = await newOrder("divergente");
    await open(page, order);
    await page.getByTestId("forma-pix").click();
    await expect(page.getByTestId("pix-copia-e-cola")).toBeVisible();
    blu("pago", (await charges(order))[0].provider_charge_id, "999.00");
    await expect(payment(page).getByRole("heading", { name: "Pagamento em conferência" })).toBeVisible({ timeout: 20_000 });
    expect(await orderStatus(order)).toBe("recebido");
    expect((await charges(order))[0].status).toBe("divergente");
  });
});

test.describe("trocar de forma", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("Pix → cartão → Pix mantém o Pix na tela; pago na escolha de outra forma, a página avisa; pagar em dobro vira alerta", async ({ page, request }) => {
    const order = await newOrder("troca");
    await open(page, order);
    await page.getByTestId("forma-pix").click();
    const code = await page.getByTestId("pix-copia-e-cola").inputValue();

    await page.getByRole("button", { name: "Pagar de outra forma" }).click();
    await expect(payment(page).getByRole("heading", { name: "Como você prefere pagar R$ 1.000,00?" })).toBeFocused();
    await page.getByTestId("forma-cartao").click();
    await expect(page.getByTestId("abrir-pagina-pagamento")).toBeVisible();

    // Volta para o Pix: o mesmo código, e as consultas automáticas não trocam a tela pelo cartão.
    await page.getByRole("button", { name: "Pagar de outra forma" }).click();
    await page.getByTestId("forma-pix").click();
    await expect(page.getByTestId("pix-copia-e-cola")).toHaveValue(code);
    await page.waitForTimeout(9_000);
    await expect(payment(page)).toHaveAttribute("data-estado", "pix");
    await expect(page.getByTestId("pix-copia-e-cola")).toHaveValue(code);
    await page.reload();
    await expect(page.getByTestId("pix-copia-e-cola")).toHaveValue(code);

    // Na escolha de outra forma a página continua conferindo: o Pix cai e ela avisa.
    await page.getByRole("button", { name: "Pagar de outra forma" }).click();
    await expect(payment(page)).toHaveAttribute("data-estado", "escolher");
    const list = await charges(order);
    expect(list.map((c) => c.provider_charge_id.split(":")[0]).sort()).toEqual(["link", "pix"]);
    blu("pago", list.find((c) => c.provider_charge_id.startsWith("pix:"))!.provider_charge_id);
    await expect(payment(page).getByRole("heading", { name: "Pagamento confirmado!" })).toBeVisible({ timeout: 20_000 });
    expect(await orderStatus(order)).toBe("pago");

    // O cliente também paga o cartão: a cobrança fica paga, o pedido não muda e a equipe recebe o alerta.
    const link = list.find((c) => c.provider_charge_id.startsWith("link:"))!.provider_charge_id;
    blu("pago", link);
    const aviso = await request.post(`/api/pagamentos/aviso?provedor=blu&segredo=${BLU_WEBHOOK_SECRET}`, {
      data: { id: link.split(":")[1], link_url: "https://link-falso.blu.com.br/x", status: "paid" },
    });
    expect(await aviso.json()).toMatchObject({ ok: true, resultado: "pago_duplicado" });
    const { data } = await service().from("orders").select("status,internal_notes").eq("id", order.id).single();
    expect(data?.status).toBe("pago");
    expect(data?.internal_notes).toMatch(/Pagamento em dobro/);

    // Aviso de um link que o site não criou (feito à mão no portal): ignorado, sem pedir reenvio.
    const unknown = await request.post(`/api/pagamentos/aviso?provedor=blu&segredo=${BLU_WEBHOOK_SECRET}`, {
      data: { id: "naoexiste123", link_url: "https://link-falso.blu.com.br/naoexiste123" },
    });
    expect(unknown.status()).toBe(200);
    expect(await unknown.json()).toMatchObject({ ok: true, ignorado: true });
  });
});

test("aviso da Blu: segredo errado é recusado; Pix pago confere as pendentes e confirma o pedido", async ({ page, request }) => {
  const order = await newOrder("aviso");
  await open(page, order);
  await page.getByTestId("forma-pix").click();
  await expect(page.getByTestId("pix-copia-e-cola")).toBeVisible();
  await page.close();
  const [charge] = await charges(order);
  const pixPaid = { id: "e2e", debt_id: "d-e2e", e2e_id: "E2E0000", movement_id: "mv-e2e", value: "1000.00" };

  const denied = await request.put(`/api/pagamentos/aviso?provedor=blu&segredo=errado-${BLU_WEBHOOK_SECRET}`, { data: pixPaid });
  expect(denied.status()).toBe(401);
  expect(await orderStatus(order)).toBe("recebido");

  // Aviso antes de a Blu dizer que foi pago: nada muda.
  const early = await request.post(`/api/pagamentos/aviso?provedor=blu&segredo=${BLU_WEBHOOK_SECRET}`, { data: pixPaid });
  expect(early.status()).toBe(200);
  expect(await orderStatus(order)).toBe("recebido");

  blu("pago", charge.provider_charge_id);
  const ok = await request.put(`/api/pagamentos/aviso?provedor=blu&segredo=${BLU_WEBHOOK_SECRET}`, { data: pixPaid });
  expect(ok.status()).toBe(200);
  expect(await ok.json()).toMatchObject({ ok: true, confirmadas: 1 });
  expect(await orderStatus(order)).toBe("pago");

  // Aviso repetido não muda nada.
  const again = await request.put(`/api/pagamentos/aviso?provedor=blu&segredo=${BLU_WEBHOOK_SECRET}`, { data: pixPaid });
  expect(await again.json()).toMatchObject({ ok: true, confirmadas: 0 });
});
