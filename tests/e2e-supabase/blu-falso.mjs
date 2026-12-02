/**
 * Blu falsa para os testes E2E (carregada com NODE_OPTIONS=--import no servidor do Next, como o ViaCEP falso).
 * Responde no endereço de homologação (https://api-hlg.blu.com.br) com o formato da documentação da Blu
 * (API Pix e API Link de Pagamento). Nenhum teste chama a Blu de verdade.
 *
 * O teste controla a situação por arquivos em BLU_FALSO_DIR:
 * - pago-<id>: Pix ou link pago (o conteúdo, se houver, é o valor pago, ex.: "999.00");
 * - vencido-<id>: Pix ou link vencido.
 */
import { existsSync, readFileSync } from "node:fs";
import { randomBytes, randomUUID } from "node:crypto";
import path from "node:path";

const BASE = "https://api-hlg.blu.com.br";
const previousFetch = globalThis.fetch;
const pixes = new Map();
const links = new Map();

const flag = (name, id) => {
  const dir = process.env.BLU_FALSO_DIR;
  if (!dir) return null;
  const file = path.join(dir, `${name}-${id}`);
  return existsSync(file) ? readFileSync(file, "utf8").trim() : null;
};

const reply = (body, status = 200) => Response.json(body, { status });

globalThis.fetch = async (input, init) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (!url.startsWith(`${BASE}/`)) return previousFetch(input, init);
  const method = (init?.method ?? "GET").toUpperCase();
  const headers = new Headers(init?.headers);
  const route = url.slice(BASE.length);
  const token = process.env.BLU_API_TOKEN;

  // --- API Pix: Authorization: Bearer <token> ---
  if (route.startsWith("/b2b/pix/")) {
    if (headers.get("authorization") !== `Bearer ${token}`) return reply({ message: "Token inválido." }, 401);
    if (method === "POST" && route === "/b2b/pix/") {
      const body = JSON.parse(String(init?.body ?? "{}"));
      if (!/^\d+\.\d{2}$/.test(body.value ?? "") || Number(body.value) <= 0) return reply({ success: false, message: "Valor deve ser maior que 0", statusCode: 422 }, 422);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(body.expires_at ?? "")) return reply({ success: false, message: "Data de expiração inválida", statusCode: 422 }, 422);
      const id = randomUUID();
      pixes.set(id, { value: body.value, expires_at: body.expires_at, description: body.description });
      return reply({ transaction_token: id });
    }
    const id = route.slice("/b2b/pix/".length);
    const pix = pixes.get(id);
    if (method !== "GET" || !pix) return reply({ message: "Nenhum pix encontrado para o identificador informado." }, 404);
    const base = { id, transaction_token: id, value: pix.value, expires_at: pix.expires_at, description: pix.description };
    const paid = flag("pago", id);
    if (paid !== null) {
      const value = paid || pix.value;
      return reply({ ...base, status: "paid", payment_inbounds: [{ data: { id: `in-${id}`, type: "payment_inbound", attributes: { value, movement_id: `mv-${id}` } } }] });
    }
    if (flag("vencido", id) !== null) return reply({ ...base, status: "expired" });
    return reply({ ...base, status: "active", emv: `00020101021226990014br.gov.bcb.pix2577pix-h.blu.com.br/qr/v2/cobv/${id}5204000053039865406${pix.value}5802BR6304E2E0` });
  }

  // --- API Link de Pagamento: token puro e Accept: version=1 ---
  if (route.startsWith("/b2b/payment_links")) {
    if (headers.get("authorization") !== token || headers.get("accept") !== "version=1") return reply({ message: "Usuário não encontrado para o token informado." }, 401);
    if (method === "POST" && route === "/b2b/payment_links") {
      const body = JSON.parse(String(init?.body ?? "{}"));
      if (!(Number(body.amount) > 0)) return reply({ message: "A validação falhou: Valor deve ser maior que 0" }, 422);
      const id = randomBytes(6).toString("hex");
      // A Blu devolve o valor do link no formato "1000.0".
      links.set(id, { amount: String(Number(body.amount).toFixed(1)), description: body.description, max: body.max_installment_number });
      return reply({
        errors: [],
        id,
        link_url: `https://link-falso.blu.com.br/${id}`,
        smart_checkout_url: `https://checkout-falso.blu.com.br/${id}`,
        expiration_date: "2099-12-31T00:00:00.000-03:00",
        message: "Link criado",
      });
    }
    const id = route.slice("/b2b/payment_links/".length);
    const link = links.get(id);
    if (method !== "GET" || !link) return reply({ message: "Nenhuma Link de Pagamento encontrado para o identificador informado." }, 404);
    const paid = flag("pago", id);
    const status = paid !== null ? "paid" : flag("vencido", id) !== null ? "expired" : "active";
    return reply({ id, status, amount: paid || link.amount, description: link.description, max_installments: link.max, link_url: `https://link-falso.blu.com.br/${id}` });
  }

  return reply({ message: "Rota da Blu falsa não existe." }, 404);
};
