import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { isOnlinePaymentEnabled, paymentConfig } from "@/lib/payments/config";
import { createMercadoPagoProvider, mercadoPagoStatus, verifyMercadoPagoSignature } from "@/lib/payments/mercadopago";
import { createSimulatedProvider } from "@/lib/payments/simulado";
import { WebhookAuthError } from "@/lib/payments/types";

const SERVICE = { SUPABASE_SERVICE_ROLE_KEY: "chave-servico-teste" };
const MP = { ...SERVICE, PAYMENT_PROVIDER: "mercadopago", MERCADOPAGO_ACCESS_TOKEN: "APP_USR-teste", MERCADOPAGO_WEBHOOK_SECRET: "segredo-teste" };

describe("escolha do provedor (PAYMENT_PROVIDER)", () => {
  it("sem variável: manual, sem cobrança online (como hoje)", () => {
    expect(paymentConfig({})).toEqual({ provider: "manual", online: false, missing: [] });
    expect(isOnlinePaymentEnabled({})).toBe(false);
  });

  it("mercadopago só liga com todas as credenciais e lista só o NOME do que falta", () => {
    expect(paymentConfig({ PAYMENT_PROVIDER: "mercadopago" })).toMatchObject({
      online: false,
      missing: ["SUPABASE_SERVICE_ROLE_KEY", "MERCADOPAGO_ACCESS_TOKEN", "MERCADOPAGO_WEBHOOK_SECRET"],
    });
    expect(isOnlinePaymentEnabled(MP)).toBe(true);
    expect(JSON.stringify(paymentConfig({ ...MP, MERCADOPAGO_WEBHOOK_SECRET: "" }))).not.toContain("APP_USR");
  });

  it("simulado liga na prévia e nunca na produção da Vercel", () => {
    expect(isOnlinePaymentEnabled({ ...SERVICE, PAYMENT_PROVIDER: "simulado", VERCEL_ENV: "preview" })).toBe(true);
    const prod = paymentConfig({ ...SERVICE, PAYMENT_PROVIDER: "simulado", VERCEL_ENV: "production" });
    expect(prod.online).toBe(false);
    expect(prod).toMatchObject({ blockedReason: expect.stringMatching(/produção/) });
  });

  it("blue (grafia antiga) leva à Blu, que só liga com as variáveis BLU_*; nome desconhecido não liga nada", () => {
    expect(paymentConfig({ ...SERVICE, PAYMENT_PROVIDER: "blue", PAYMENT_BLUE_API_KEY: "x", PAYMENT_WEBHOOK_SECRET: "y" })).toMatchObject({
      provider: "blu",
      online: false,
      missing: ["BLU_API_TOKEN", "BLU_WEBHOOK_SECRET", "BLU_AMBIENTE"],
    });
    expect(paymentConfig({ PAYMENT_PROVIDER: "pagseguro" })).toEqual({ provider: "invalido", online: false, missing: [], blockedReason: expect.stringMatching(/não existe/) });
  });
});

describe("modo simulado", () => {
  it("a página de pagamento é da própria loja", async () => {
    const charge = await createSimulatedProvider().createCharge({
      reference: "PED-12-abcd1234",
      orderCode: "PED-12",
      amountCents: 100,
      description: "x",
      customer: { name: "Ana", phone: "5544999999999", email: null },
      returnUrl: "https://loja/pedido",
      notificationUrl: "https://loja/aviso",
    });
    expect(charge).toEqual({ providerChargeId: "PED-12-abcd1234", checkoutUrl: "/pagamento-simulado/PED-12-abcd1234", expiresAt: null });
  });
});

describe("Mercado Pago", () => {
  const input = {
    reference: "PED-1023-0a1b2c3d",
    orderCode: "PED-1023",
    amountCents: 129990,
    description: "Pedido PED-1023 · AzConfort",
    customer: { name: "Ana Souza", phone: "5544999999999", email: "ana@exemplo.com" },
    returnUrl: "https://www.azconfort.com.br/pedido/PED-1023?t=tok",
    notificationUrl: "https://www.azconfort.com.br/api/pagamentos/aviso?provedor=mercadopago",
  };

  it("cria a preferência com o valor do pedido, a nossa referência e o aviso", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: "pref-1", init_point: "https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=pref-1" }), { status: 201 }));
    const charge = await createMercadoPagoProvider(MP, fetchMock as unknown as typeof fetch).createCharge(input);
    expect(charge).toEqual({ providerChargeId: input.reference, checkoutUrl: "https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=pref-1", expiresAt: null });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.mercadopago.com/checkout/preferences");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer APP_USR-teste");
    const body = JSON.parse(String(init.body));
    expect(body.items).toEqual([{ id: "PED-1023", title: input.description, quantity: 1, currency_id: "BRL", unit_price: 1299.9 }]);
    expect(body.external_reference).toBe(input.reference);
    expect(body.notification_url).toBe(input.notificationUrl);
    expect(body.back_urls.success).toBe(input.returnUrl);
  });

  it("erro do Mercado Pago não vira link", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ message: "invalid" }), { status: 400 }));
    await expect(createMercadoPagoProvider(MP, fetchMock as unknown as typeof fetch).createCharge(input)).rejects.toThrow(/HTTP 400/);
  });

  it("situações do Mercado Pago", () => {
    expect(mercadoPagoStatus("approved")).toBe("pago");
    expect(mercadoPagoStatus("rejected")).toBe("falhou");
    expect(mercadoPagoStatus("refunded")).toBe("estornado");
    expect(mercadoPagoStatus("in_process")).toBe("pendente");
  });

  function signed(dataId: string, secret = "segredo-teste") {
    const ts = "1704908010";
    const requestId = "req-1";
    const v1 = createHmac("sha256", secret).update(`id:${dataId};request-id:${requestId};ts:${ts};`).digest("hex");
    return new Headers({ "x-signature": `ts=${ts},v1=${v1}`, "x-request-id": requestId });
  }

  it("assinatura do aviso: confere a certa e recusa a errada", () => {
    const url = new URL("https://loja/api/pagamentos/aviso?provedor=mercadopago&type=payment&data.id=123");
    expect(verifyMercadoPagoSignature({ headers: signed("123"), url, secret: "segredo-teste" })).toBe(true);
    expect(verifyMercadoPagoSignature({ headers: signed("123", "outro"), url, secret: "segredo-teste" })).toBe(false);
    expect(verifyMercadoPagoSignature({ headers: new Headers(), url, secret: "segredo-teste" })).toBe(false);
  });

  it("aviso de pagamento: a situação e o valor vêm da consulta à API, não do aviso", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ status: "approved", external_reference: input.reference, transaction_amount: 1299.9 }), { status: 200 }));
    const provider = createMercadoPagoProvider(MP, fetchMock as unknown as typeof fetch);
    const url = new URL("https://loja/api/pagamentos/aviso?provedor=mercadopago&type=payment&data.id=987");
    const update = await provider.parseWebhook({ rawBody: '{"type":"payment","data":{"id":"987"}}', headers: signed("987"), url });
    expect(update).toEqual({ providerChargeId: input.reference, status: "pago", amountCents: 129990 });
    expect((fetchMock.mock.calls as unknown as [string][])[0]?.[0]).toBe("https://api.mercadopago.com/v1/payments/987");
  });

  it("aviso falso é recusado sem consultar a API; aviso que não é de pagamento é ignorado", async () => {
    const fetchMock = vi.fn();
    const provider = createMercadoPagoProvider(MP, fetchMock as unknown as typeof fetch);
    const url = new URL("https://loja/api/pagamentos/aviso?provedor=mercadopago&type=payment&data.id=987");
    await expect(provider.parseWebhook({ rawBody: "", headers: signed("987", "falso"), url })).rejects.toBeInstanceOf(WebhookAuthError);
    const orderUrl = new URL("https://loja/api/pagamentos/aviso?provedor=mercadopago&type=merchant_order&data.id=5");
    expect(await provider.parseWebhook({ rawBody: "", headers: signed("5"), url: orderUrl })).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
