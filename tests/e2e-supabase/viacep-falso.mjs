/**
 * ViaCEP falso para os testes E2E (carregado com NODE_OPTIONS=--import no servidor do Next).
 * Nenhum teste chama o serviço de verdade. Cada consulta é anotada em VIACEP_FALSO_LOG (para contar chamadas).
 * CEP 00000000 = "não encontrado". Responde em 300 ms (dá tempo de testar um clique durante a busca).
 * Cidades atendidas (issue #28): por padrão, Maringá/PR (atendida). 85801000 = Cascavel/PR e 01310100 = São
 * Paulo/SP, as duas fora da lista.
 */
import { appendFileSync } from "node:fs";

const realFetch = globalThis.fetch;

globalThis.fetch = async (input, init) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const match = /^https:\/\/viacep\.com\.br\/ws\/(\d{8})\/json\/?$/.exec(url);
  if (!match) return realFetch(input, init);
  if (process.env.VIACEP_FALSO_LOG) appendFileSync(process.env.VIACEP_FALSO_LOG, `${match[1]}\n`);
  await new Promise((resolve) => setTimeout(resolve, 300));
  if (match[1] === "00000000") return Response.json({ erro: true });
  const fora = { "85801000": ["Cascavel", "PR"], "01310100": ["São Paulo", "SP"] }[match[1]];
  const [localidade, uf] = fora ?? ["Maringá", "PR"];
  return Response.json({ logradouro: "Rua do Teste", bairro: "Bairro do Teste", localidade, uf });
};
