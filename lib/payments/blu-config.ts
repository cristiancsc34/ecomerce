/**
 * Variáveis da Blu (só no servidor, nunca `NEXT_PUBLIC_`). Lido por lib/payments/config.ts (o que falta, o que está
 * errado) e por lib/payments/blu.ts (a integração). Nenhum valor aparece em mensagem: só o NOME da variável.
 *
 * - BLU_API_TOKEN: token de integração da Blu (um por CNPJ), enviado pelo time de integração da Blu.
 * - BLU_WEBHOOK_SECRET: segredo que vai na URL do aviso cadastrada na Blu (a Blu não assina os avisos).
 * - BLU_AMBIENTE: "homologacao" (api-hlg.blu.com.br, sem dinheiro; nunca na loja de verdade) ou "producao"
 *   (api.blu.com.br; só na produção da Vercel, para cobrança real nunca cair no banco de teste das prévias).
 * - BLU_API_URL (opcional): outro endereço da API, se a Blu pedir. Só https (http só em localhost, para testes).
 * - BLU_MAX_PARCELAS (opcional, 1 a 12, padrão 12): máximo de parcelas no cartão (link de pagamento da Blu).
 * - BLU_PIX_VALIDADE_DIAS (opcional, 1 a 30, padrão 1): por quantos dias o Pix vale (vence no fim do dia).
 */

type Env = Record<string, string | undefined>;

export const BLU_REQUIRED_ENV = ["BLU_API_TOKEN", "BLU_WEBHOOK_SECRET", "BLU_AMBIENTE"];
export const BLU_OPTIONAL_ENV = ["BLU_API_URL", "BLU_MAX_PARCELAS", "BLU_PIX_VALIDADE_DIAS"];

const BASE_URL = {
  homologacao: "https://api-hlg.blu.com.br",
  producao: "https://api.blu.com.br",
} as const;

export type BluAmbiente = keyof typeof BASE_URL;

export type BluSettings = {
  ambiente: BluAmbiente;
  baseUrl: string;
  token: string;
  webhookSecret: string;
  maxInstallments: number;
  pixValidityDays: number;
};

/** Segredo curto é fácil de adivinhar: a URL do aviso é a única proteção (a Blu não assina os avisos). */
export const MIN_WEBHOOK_SECRET_LENGTH = 24;

const isProduction = (env: Env) => (env.VERCEL_ENV || env.NEXT_PUBLIC_VERCEL_ENV || "").trim() === "production";

/** Endereços da loja de verdade: se VERCEL_ENV faltar, a homologação não liga com o site neles. */
const LIVE_HOSTS = ["azconfort.com.br", "www.azconfort.com.br"];

function isLiveSite(env: Env): boolean {
  // Quando a Vercel diz o ambiente, ele vale (uma prévia pode herdar o endereço da produção em NEXT_PUBLIC_SITE_URL).
  const vercelEnv = (env.VERCEL_ENV || env.NEXT_PUBLIC_VERCEL_ENV || "").trim();
  if (vercelEnv) return vercelEnv === "production";
  const site = env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!site) return false;
  try {
    return LIVE_HOSTS.includes(new URL(site).hostname.toLowerCase());
  } catch {
    return false;
  }
}

function intInRange(raw: string | undefined, min: number, max: number, fallback: number): number | null {
  const value = raw?.trim();
  if (!value) return fallback;
  if (!/^\d{1,3}$/.test(value)) return null;
  const n = Number(value);
  return n >= min && n <= max ? n : null;
}

function parseBaseUrl(raw: string | undefined, ambiente: BluAmbiente, env: Env): string | null {
  const value = raw?.trim();
  if (!value) return BASE_URL[ambiente];
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  const local = url.protocol === "http:" && (url.hostname === "localhost" || url.hostname === "127.0.0.1");
  if (url.protocol !== "https:" && !(local && !isProduction(env))) return null;
  if (url.username || url.password || url.search || url.hash) return null;
  return url.origin + url.pathname.replace(/\/+$/, "");
}

/**
 * Lê e confere as variáveis. Devolve as configurações ou o motivo do bloqueio (sem valores). Não confere o que falta
 * (lib/payments/config.ts faz isso): com variável ausente, o motivo é o primeiro problema encontrado.
 */
export function readBluSettings(env: Env): { ok: true; settings: BluSettings } | { ok: false; reason: string } {
  const ambienteRaw = env.BLU_AMBIENTE?.trim().toLowerCase() ?? "";
  if (ambienteRaw !== "homologacao" && ambienteRaw !== "producao") {
    return { ok: false, reason: 'BLU_AMBIENTE precisa ser "homologacao" ou "producao".' };
  }
  const ambiente = ambienteRaw as BluAmbiente;
  if (ambiente === "homologacao" && isLiveSite(env)) {
    // Na homologação nenhum dinheiro entra: na loja de verdade o cliente acharia que pagou.
    return { ok: false, reason: "A Blu em homologação não liga na produção (BLU_AMBIENTE=producao para cobrar de verdade)." };
  }
  if (ambiente === "producao" && !isProduction(env)) {
    // Numa prévia (banco de teste) ou no computador, a cobrança seria de verdade e ninguém da loja a veria no painel.
    return { ok: false, reason: "A Blu em produção só liga na produção da Vercel: nas prévias e no computador, use BLU_AMBIENTE=homologacao." };
  }
  const baseUrl = parseBaseUrl(env.BLU_API_URL, ambiente, env);
  if (!baseUrl) return { ok: false, reason: "BLU_API_URL precisa ser um endereço https:// sem usuário, senha ou parâmetros." };
  if ((ambiente === "producao" || isLiveSite(env)) && new URL(baseUrl).hostname === new URL(BASE_URL.homologacao).hostname) {
    // Mesmo motivo: a homologação não recebe dinheiro, mas devolveria "pago" e o pedido seria confirmado.
    return { ok: false, reason: "BLU_API_URL aponta para a homologação da Blu: na produção, deixe em branco (ou use o endereço de produção)." };
  }
  const token = env.BLU_API_TOKEN?.trim() ?? "";
  if (!token) return { ok: false, reason: "Falta BLU_API_TOKEN." };
  const webhookSecret = env.BLU_WEBHOOK_SECRET?.trim() ?? "";
  if (webhookSecret.length < MIN_WEBHOOK_SECRET_LENGTH || !/^[A-Za-z0-9_-]+$/.test(webhookSecret)) {
    return { ok: false, reason: `BLU_WEBHOOK_SECRET precisa ter pelo menos ${MIN_WEBHOOK_SECRET_LENGTH} letras, números, - ou _.` };
  }
  const maxInstallments = intInRange(env.BLU_MAX_PARCELAS, 1, 12, 12);
  if (maxInstallments === null) return { ok: false, reason: "BLU_MAX_PARCELAS precisa ser um número de 1 a 12." };
  const pixValidityDays = intInRange(env.BLU_PIX_VALIDADE_DIAS, 1, 30, 1);
  if (pixValidityDays === null) return { ok: false, reason: "BLU_PIX_VALIDADE_DIAS precisa ser um número de 1 a 30." };
  return { ok: true, settings: { ambiente, baseUrl, token, webhookSecret, maxInstallments, pixValidityDays } };
}
