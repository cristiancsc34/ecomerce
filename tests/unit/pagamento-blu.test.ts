import { describe, expect, it, vi } from "vitest";
import {
  bluAmountToCents,
  bluLinkToLookup,
  bluPixToLookup,
  centsToBluAmount,
  createBluProvider,
  pixExpirationDate,
  pixExpiresAtIso,
} from "@/lib/payments/blu";
import { readBluSettings } from "@/lib/payments/blu-config";
import { paymentConfig } from "@/lib/payments/config";
import { PaymentConfigError, WebhookAuthError, type ChargeInput } from "@/lib/payments/types";

const TOKEN = "token-blu-de-teste-123";
const SECRET = "segredo-do-aviso-com-32-caracteres";
const BLU = {
  SUPABASE_SERVICE_ROLE_KEY: "chave-servico-teste",
  PAYMENT_PROVIDER: "blu",
  BLU_API_TOKEN: TOKEN,
  BLU_WEBHOOK_SECRET: SECRET,
  BLU_AMBIENTE: "homologacao",
};
const PIX_TOKEN = "6f1c2a9e-1b2c-4d5e-8f90-123456789abc";
const EMV = "00020101021226990014br.gov.bcb.pix2577pix-h.blu.com.br/qr/v2/cobv/abc5204000053039865407 1299.905802BR6304ABCD";

const input = (method: ChargeInput["method"]): ChargeInput => ({
  reference: "PED-1023-0a1b2c3d",
  orderCode: "PED-1023",
  amountCents: 129990,
  description: "Pedido PED-1023 · AzConfort",
  customer: { name: "Ana Souza", phone: "5544999999999", email: "ana@exemplo.com" },
  returnUrl: "https://loja.exemplo/pedido/PED-1023?t=x",
  notificationUrl: "https://loja.exemplo/api/pagamentos/aviso?provedor=blu",
  method,
});

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

/** fetch falso: responde na ordem e guarda as chamadas. */
function fakeFetch(...responses: Response[]) {
  const fn = vi.fn(async (...args: Parameters<typeof fetch>) => {
    void args;
    const next = responses.shift();
    if (!next) throw new Error("chamada a mais");
    return next;
  });
  return fn;
}

const webhook = (body: unknown, url = `https://loja.exemplo/api/pagamentos/aviso?provedor=blu&segredo=${SECRET}`, headers: HeadersInit = {}) => ({
  rawBody: typeof body === "string" ? body : JSON.stringify(body),
  headers: new Headers(headers),
  url: new URL(url),
});

describe("Blu: configuração", () => {
  it("só liga com token, segredo e ambiente; lista só o NOME do que falta", () => {
    expect(paymentConfig({ SUPABASE_SERVICE_ROLE_KEY: "x", PAYMENT_PROVIDER: "blu" })).toMatchObject({
      provider: "blu",
      online: false,
      missing: ["BLU_API_TOKEN", "BLU_WEBHOOK_SECRET", "BLU_AMBIENTE"],
    });
    expect(paymentConfig(BLU)).toEqual({ provider: "blu", online: true, missing: [] });
    expect(JSON.stringify(paymentConfig({ ...BLU, BLU_AMBIENTE: "teste" }))).not.toContain(TOKEN);
  });

  it("homologação nunca liga na produção da Vercel (o cliente acharia que pagou)", () => {
    const prod = paymentConfig({ ...BLU, VERCEL_ENV: "production" });
    expect(prod.online).toBe(false);
    expect(prod).toMatchObject({ blockedReason: expect.stringMatching(/homologação/) });
    expect(paymentConfig({ ...BLU, VERCEL_ENV: "production", BLU_AMBIENTE: "producao" }).online).toBe(true);
    expect(paymentConfig({ ...BLU, VERCEL_ENV: "production", BLU_AMBIENTE: "PRODUCAO" }).online).toBe(true);
    // Sem VERCEL_ENV, o endereço da loja de verdade também barra a homologação.
    const site = paymentConfig({ ...BLU, NEXT_PUBLIC_SITE_URL: "https://www.azconfort.com.br" });
    expect(site).toMatchObject({ online: false, blockedReason: expect.stringMatching(/homologação/) });
    expect(paymentConfig({ ...BLU, NEXT_PUBLIC_SITE_URL: "https://azconfort-git-x.vercel.app" }).online).toBe(true);
    // Prévia que herdou o endereço da produção: a Vercel diz que é prévia, e isso vale.
    expect(paymentConfig({ ...BLU, VERCEL_ENV: "preview", NEXT_PUBLIC_SITE_URL: "https://www.azconfort.com.br" }).online).toBe(true);
  });

  it("produção da Blu só liga na produção da Vercel (numa prévia, a cobrança real cairia no banco de teste)", () => {
    for (const env of [{}, { VERCEL_ENV: "preview" }, { VERCEL_ENV: "development" }, { NEXT_PUBLIC_SITE_URL: "https://www.azconfort.com.br" }]) {
      expect(paymentConfig({ ...BLU, ...env, BLU_AMBIENTE: "producao" })).toMatchObject({
        online: false,
        blockedReason: expect.stringMatching(/só liga na produção da Vercel/),
      });
    }
    expect(paymentConfig({ ...BLU, NEXT_PUBLIC_VERCEL_ENV: "production", BLU_AMBIENTE: "producao" }).online).toBe(true);
  });

  it("ambiente escolhe o endereço da API; BLU_API_URL só https (http só em localhost, fora da produção)", () => {
    const base = (env: Record<string, string>) => {
      const r = readBluSettings({ ...BLU, ...env });
      return r.ok ? r.settings.baseUrl : r.reason;
    };
    expect(base({})).toBe("https://api-hlg.blu.com.br");
    expect(base({ BLU_AMBIENTE: "producao", VERCEL_ENV: "production" })).toBe("https://api.blu.com.br");
    expect(base({ BLU_API_URL: "https://outra.blu.com.br/" })).toBe("https://outra.blu.com.br");
    expect(base({ BLU_API_URL: "http://127.0.0.1:4010" })).toBe("http://127.0.0.1:4010");
    expect(base({ BLU_API_URL: "http://api.blu.com.br" })).toMatch(/https/);
    expect(base({ BLU_API_URL: "https://u:s@api.blu.com.br" })).toMatch(/https/);
    expect(readBluSettings({ ...BLU, BLU_AMBIENTE: "producao", VERCEL_ENV: "production", BLU_API_URL: "http://localhost:4010" }).ok).toBe(false);
    // Produção apontando para a homologação: a Blu de teste diria "pago" sem dinheiro nenhum.
    expect(base({ BLU_AMBIENTE: "producao", VERCEL_ENV: "production", BLU_API_URL: "https://api-hlg.blu.com.br" })).toMatch(/homologação/);
    expect(base({ BLU_AMBIENTE: "producao", VERCEL_ENV: "production", BLU_API_URL: "https://api-hlg.blu.com.br/" })).toMatch(/homologação/);
    expect(base({ NEXT_PUBLIC_SITE_URL: "https://www.azconfort.com.br", BLU_API_URL: "https://api-hlg.blu.com.br" })).toMatch(/homologação/);
    expect(base({ BLU_API_URL: "https://api-hlg.blu.com.br" })).toBe("https://api-hlg.blu.com.br");
  });

  it("segredo do aviso curto e parcelas fora de 1 a 12 bloqueiam", () => {
    expect(paymentConfig({ ...BLU, BLU_WEBHOOK_SECRET: "curto" })).toMatchObject({ online: false, blockedReason: expect.stringMatching(/BLU_WEBHOOK_SECRET/) });
    expect(paymentConfig({ ...BLU, BLU_MAX_PARCELAS: "13" })).toMatchObject({ online: false, blockedReason: expect.stringMatching(/BLU_MAX_PARCELAS/) });
    expect(paymentConfig({ ...BLU, BLU_MAX_PARCELAS: "6" }).online).toBe(true);
    expect(paymentConfig({ ...BLU, BLU_PIX_VALIDADE_DIAS: "0" }).online).toBe(false);
  });
});

describe("Blu: valores e datas", () => {
  it("centavos ↔ texto da Blu, sem erro de arredondamento", () => {
    expect(centsToBluAmount(129990)).toBe("1299.90");
    expect(centsToBluAmount(5)).toBe("0.05");
    expect(centsToBluAmount(100)).toBe("1.00");
    expect(() => centsToBluAmount(0)).toThrow();
    expect(() => centsToBluAmount(10.5)).toThrow();
    expect(bluAmountToCents("1299.90")).toBe(129990);
    expect(bluAmountToCents("4500.0")).toBe(450000);
    expect(bluAmountToCents("1")).toBe(100);
    expect(bluAmountToCents("0.05")).toBe(5);
    expect(bluAmountToCents(1299.9)).toBe(129990);
    expect(bluAmountToCents("1.299,90")).toBeNull();
    expect(bluAmountToCents("-10.00")).toBeNull();
    expect(bluAmountToCents("")).toBeNull();
    expect(bluAmountToCents(undefined)).toBeNull();
  });

  it("validade do Pix conta os dias no fuso de Brasília e vale até o fim do dia", () => {
    // 02h de 02/12 em UTC ainda é 01/12 em Brasília.
    expect(pixExpirationDate(1, new Date("2026-12-02T02:00:00Z"))).toBe("2026-12-02");
    expect(pixExpirationDate(1, new Date("2026-12-31T15:00:00Z"))).toBe("2027-01-01");
    expect(pixExpiresAtIso("2026-12-02")).toBe("2026-12-02T23:59:59-03:00");
    expect(pixExpiresAtIso("02/12/2026")).toBeNull();
  });
});

describe("Blu: situação da cobrança", () => {
  it("Pix pago usa o valor que entrou de verdade (payment_inbounds)", () => {
    const pix = { status: "paid", value: "1299.90", payment_inbounds: [{ data: { attributes: { value: "1299.90" } } }] };
    expect(bluPixToLookup("pix:x", pix)).toEqual({ providerChargeId: "pix:x", status: "pago", amountCents: 129990 });
    // Entrada sem status "paid" também é pagamento; valor ilegível vira null (o banco não confirma: divergente).
    expect(bluPixToLookup("pix:x", { status: "active", payment_inbounds: [{ data: { attributes: { value: "??" } } }] })).toMatchObject({ status: "pago", amountCents: null });
    expect(bluPixToLookup("pix:x", { status: "paid", value: "10.00" })).toMatchObject({ status: "pago", amountCents: 1000 });
  });

  it("Pix devolvido por inteiro vira estorno; vencido vira expirado; aberto devolve o copia e cola", () => {
    const refunded = {
      status: "paid",
      payment_inbounds: [{ data: { attributes: { value: "10.00", refunds: [{ data: { attributes: { value: "10.00", status: "confirmed" } } }] } } }],
    };
    expect(bluPixToLookup("pix:x", refunded)).toMatchObject({ status: "estornado", amountCents: 1000 });
    const pending = { ...refunded, payment_inbounds: [{ data: { attributes: { value: "10.00", refunds: [{ data: { attributes: { value: "10.00", status: "pending" } } }] } } }] };
    expect(bluPixToLookup("pix:x", pending)).toMatchObject({ status: "pago" });
    expect(bluPixToLookup("pix:x", { status: "expired" })).toEqual({ providerChargeId: "pix:x", status: "expirado", amountCents: null });
    expect(bluPixToLookup("pix:x", { status: "active", emv: EMV, expires_at: "2026-12-03" })).toEqual({
      providerChargeId: "pix:x",
      status: "pendente",
      amountCents: null,
      pix: { copyPaste: EMV, expiresAt: "2026-12-03T23:59:59-03:00" },
    });
  });

  it("link de pagamento: pago com o valor do link, vencido, e o resto continua pendente", () => {
    expect(bluLinkToLookup("link:9", { status: "paid", amount: "4500.0" })).toEqual({ providerChargeId: "link:9", status: "pago", amountCents: 450000 });
    expect(bluLinkToLookup("link:9", { status: "expired" })).toMatchObject({ status: "expirado" });
    expect(bluLinkToLookup("link:9", { status: "canceled" })).toMatchObject({ status: "falhou" });
    expect(bluLinkToLookup("link:9", { status: "active" })).toMatchObject({ status: "pendente" });
    expect(bluLinkToLookup("link:9", {})).toMatchObject({ status: "pendente" });
  });
});

describe("Blu: cobranças", () => {
  it("Pix: cria com o valor do pedido e a nossa referência, e busca o copia e cola na consulta", async () => {
    const fetch = fakeFetch(json({ transaction_token: PIX_TOKEN }), json({ transaction_token: PIX_TOKEN, status: "active", emv: EMV, expires_at: "2026-12-03" }));
    const provider = createBluProvider(BLU, fetch);
    const charge = await provider.createCharge(input("pix"));
    expect(charge).toEqual({
      providerChargeId: `pix:${PIX_TOKEN}`,
      checkoutUrl: null,
      expiresAt: "2026-12-03T23:59:59-03:00",
      pix: { copyPaste: EMV, expiresAt: "2026-12-03T23:59:59-03:00" },
    });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe("https://api-hlg.blu.com.br/b2b/pix/");
    expect(init?.method).toBe("POST");
    expect((init?.headers as Record<string, string>).Authorization).toBe(`Bearer ${TOKEN}`);
    const body = JSON.parse(String(init?.body));
    expect(body).toMatchObject({ value: "1299.90", description: "Pedido PED-1023 · AzConfort", description_internal: "PED-1023-0a1b2c3d" });
    expect(body.expires_at).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(fetch.mock.calls[1][0]).toBe(`https://api-hlg.blu.com.br/b2b/pix/${PIX_TOKEN}`);
  });

  it("Pix sem copia e cola ou com identificador estranho não vira cobrança", async () => {
    await expect(createBluProvider(BLU, fakeFetch(json({ transaction_token: PIX_TOKEN }), json({ status: "active" }))).createCharge(input("pix"))).rejects.toThrow(/código do Pix/);
    await expect(createBluProvider(BLU, fakeFetch(json({ transaction_token: "../admin" }))).createCharge(input("pix"))).rejects.toThrow(/inválido/);
  });

  it("cartão: link de pagamento com o token puro, Accept version=1, CPF e o máximo de parcelas; sem dados de contato", async () => {
    const fetch = fakeFetch(
      json({ errors: [], id: "a1b2c3d4", link_url: "https://link.blu.com.br/a1b2", smart_checkout_url: "https://checkout.blu.com.br/a1b2", expiration_date: "2026-12-09T00:00:00.000-03:00" }),
    );
    const provider = createBluProvider({ ...BLU, BLU_MAX_PARCELAS: "6" }, fetch);
    const charge = await provider.createCharge(input("cartao"));
    expect(charge).toEqual({ providerChargeId: "link:a1b2c3d4", checkoutUrl: "https://checkout.blu.com.br/a1b2", expiresAt: "2026-12-09T03:00:00.000Z" });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe("https://api-hlg.blu.com.br/b2b/payment_links");
    const headers = init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe(TOKEN);
    expect(headers.Accept).toBe("version=1");
    const body = JSON.parse(String(init?.body));
    expect(body).toEqual({ amount: "1299.90", description: "Pedido PED-1023 · AzConfort", document_type: "CPF", customer_cnpj: null, max_installment_number: "6" });
    expect(provider.maxInstallments).toBe(6);
    expect(provider.methodOf?.(charge.providerChargeId)).toBe("cartao");
  });

  it("link sem https não é mostrado ao cliente; sem forma escolhida não cria nada", async () => {
    await expect(createBluProvider(BLU, fakeFetch(json({ id: "a1b2c3d4", link_url: "http://link.blu.com.br/x" }))).createCharge(input("cartao"))).rejects.toThrow(/link/);
    const fetch = fakeFetch();
    await expect(createBluProvider(BLU, fetch).createCharge(input(null))).rejects.toBeInstanceOf(PaymentConfigError);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("erro da Blu vira mensagem curta, sem o token", async () => {
    const provider = createBluProvider(BLU, fakeFetch(json({ message: "Usuário não encontrado para o token informado." }, 401)));
    const err = await provider.createCharge(input("pix")).catch((e: Error) => e);
    expect(String(err)).toMatch(/HTTP 401/);
    expect(String(err)).not.toContain(TOKEN);
  });

  it("consulta: Pix pelo transaction_token e link pelo id; identificador estranho nem chega na Blu", async () => {
    const fetch = fakeFetch(json({ status: "paid", value: "1299.90", payment_inbounds: [{ data: { attributes: { value: "1299.90" } } }] }), json({ status: "paid", amount: "1299.9" }));
    const provider = createBluProvider(BLU, fetch);
    expect(await provider.checkStatus!(`pix:${PIX_TOKEN}`)).toEqual({ providerChargeId: `pix:${PIX_TOKEN}`, status: "pago", amountCents: 129990 });
    expect(await provider.checkStatus!("link:a1b2c3d4")).toEqual({ providerChargeId: "link:a1b2c3d4", status: "pago", amountCents: 129990 });
    expect(fetch.mock.calls[1][0]).toBe("https://api-hlg.blu.com.br/b2b/payment_links/a1b2c3d4");
    await expect(provider.checkStatus!("pix:a/../b")).rejects.toThrow();
    await expect(provider.checkStatus!("PED-1-abc")).rejects.toThrow();
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});

describe("Blu: aviso (webhook)", () => {
  it("segredo errado ou ausente é recusado sem consultar a Blu", async () => {
    const fetch = fakeFetch();
    const provider = createBluProvider(BLU, fetch);
    await expect(provider.parseWebhook(webhook({ id: "1", link_url: "x" }, "https://loja.exemplo/api/pagamentos/aviso?provedor=blu&segredo=errado"))).rejects.toBeInstanceOf(WebhookAuthError);
    await expect(provider.parseWebhook(webhook({ id: "1" }, "https://loja.exemplo/api/pagamentos/aviso?provedor=blu"))).rejects.toBeInstanceOf(WebhookAuthError);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("link pago: a situação e o valor vêm da consulta, não do aviso (segredo também vale no cabeçalho)", async () => {
    const fetch = fakeFetch(json({ id: "a1b2c3d4", status: "active", amount: "1299.90" }));
    const provider = createBluProvider(BLU, fetch);
    const forged = { id: "a1b2c3d4", status: "paid", amount: "1299.90", link_url: "https://link.blu.com.br/a1b2", payment_link_transaction: { status: "confirmed" } };
    const result = await provider.parseWebhook(webhook(forged, "https://loja.exemplo/api/pagamentos/aviso?provedor=blu", { "x-webhook-secret": SECRET }));
    expect(result).toEqual({ providerChargeId: "link:a1b2c3d4", status: "pendente", amountCents: null });
  });

  it("link que a Blu não conhece é ignorado; falha temporária pede reenvio", async () => {
    expect(await createBluProvider(BLU, fakeFetch(json({ message: "Nenhuma Link de Pagamento encontrado" }, 404))).parseWebhook(webhook({ id: "a1b2c3d4", link_url: "x" }))).toBeNull();
    await expect(createBluProvider(BLU, fakeFetch(json({}, 502))).parseWebhook(webhook({ id: "a1b2c3d4", link_url: "x" }))).rejects.toThrow(/502/);
  });

  it("Pix pago não diz qual cobrança foi: pede a conferência das pendentes de Pix (primeiro as do mesmo valor)", async () => {
    const fetch = fakeFetch();
    const provider = createBluProvider(BLU, fetch);
    const pixPaid = { id: "x1", debt_id: "d1", e2e_id: "E123", movement_id: "m1", value: "1299.90", debit_party: { name: "Ana" } };
    expect(await provider.parseWebhook(webhook(pixPaid))).toEqual({ reconcile: true, method: "pix", amountCents: 129990 });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("aviso de teste, vazio ou de outro assunto é ignorado", async () => {
    const provider = createBluProvider(BLU, fakeFetch());
    expect(await provider.parseWebhook(webhook({ status: "success" }))).toBeNull();
    expect(await provider.parseWebhook(webhook(""))).toBeNull();
    expect(await provider.parseWebhook(webhook("não é json"))).toBeNull();
    expect(await provider.parseWebhook(webhook([1, 2]))).toBeNull();
  });
});
