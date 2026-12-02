import "server-only";
import { SERVED_AREAS, servedAreaFor, servedAreasEnabled, type ServedArea } from "./served-cities";
import { lookupCep } from "./viacep";

/**
 * O CEP está numa cidade atendida? A cidade e a UF vêm do CEP, consultadas no
 * servidor (nunca do que o navegador mandou). Sem lista de cidades, tudo é
 * "livre" (vale só o que o painel cadastrou em Entrega e avisos).
 */
export type Coverage =
  | { status: "livre" }
  | { status: "atendido"; cidade: string; uf: string }
  | { status: "fora"; cidade: string; uf: string }
  | { status: "cep_invalido" }
  | { status: "erro" };

export async function checkCoverage(cep: string, options: { areas?: readonly ServedArea[]; fetchImpl?: typeof fetch } = {}): Promise<Coverage> {
  const areas = options.areas ?? SERVED_AREAS;
  if (!servedAreasEnabled(areas)) return { status: "livre" };
  const digits = cep.replace(/\D/g, "");
  if (digits.length !== 8) return { status: "cep_invalido" };
  try {
    const address = await lookupCep(digits, options.fetchImpl);
    if (!address || !address.cidade) return { status: "cep_invalido" };
    return servedAreaFor(address.cidade, address.uf, areas)
      ? { status: "atendido", cidade: address.cidade, uf: address.uf }
      : { status: "fora", cidade: address.cidade, uf: address.uf };
  } catch {
    return { status: "erro" };
  }
}

export const COVERAGE_MESSAGES = {
  fora: (c: { cidade: string; uf: string }) => `Ainda não entregamos em ${c.cidade}/${c.uf}. Por enquanto, entregamos só nas cidades atendidas do Paraná.`,
  cep_invalido: "CEP não encontrado. Confira os números.",
  erro: "Não foi possível conferir o CEP agora. Tente de novo em instantes.",
} as const;
