import "server-only";

/**
 * Endereço pelo CEP no ViaCEP (serviço público e gratuito, sem chave). Feito só
 * no servidor. `null` = CEP não existe; lança erro se a consulta falhar.
 *
 * O mesmo CEP costuma ser consultado duas vezes seguidas (preencher o endereço e
 * conferir a área atendida): a resposta fica guardada por 10 minutos nesta
 * instância, e consultas simultâneas do mesmo CEP viram uma só. Falha não fica
 * guardada.
 */
export type CepAddress = { rua: string; bairro: string; cidade: string; uf: string };

const TTL_MS = 10 * 60_000;
const MAX_ENTRIES = 500;
const cache = new Map<string, { at: number; value: Promise<CepAddress | null> }>();

async function fetchCep(digits: string, fetchImpl: typeof fetch): Promise<CepAddress | null> {
  const res = await fetchImpl(`https://viacep.com.br/ws/${digits}/json/`, { signal: AbortSignal.timeout(6000), cache: "no-store" });
  const body = (await res.json().catch(() => null)) as Record<string, string | boolean> | null;
  if (!res.ok) throw new Error(`ViaCEP respondeu HTTP ${res.status}.`);
  if (!body || body.erro) return null;
  return {
    rua: String(body.logradouro ?? ""),
    bairro: String(body.bairro ?? ""),
    cidade: String(body.localidade ?? ""),
    uf: String(body.uf ?? ""),
  };
}

export async function lookupCep(digits: string, fetchImpl?: typeof fetch): Promise<CepAddress | null> {
  if (!/^\d{8}$/.test(digits)) return null;
  // Com um fetch próprio (testes), sem memória.
  if (fetchImpl) return fetchCep(digits, fetchImpl);
  const hit = cache.get(digits);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const value = fetchCep(digits, fetch);
  if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value!);
  cache.set(digits, { at: Date.now(), value });
  value.catch(() => cache.delete(digits));
  return value;
}
