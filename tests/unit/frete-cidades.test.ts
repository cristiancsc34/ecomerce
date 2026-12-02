import { describe, expect, it, vi } from "vitest";
import { normalizeCity, SERVED_AREAS, servedAreaFor, servedAreasEnabled } from "@/lib/shipping/served-cities";

vi.mock("server-only", () => ({}));
const { checkCoverage } = await import("@/lib/shipping/coverage");

/** Cidades atendidas (issue #28): frete grátis nelas, compra bloqueada fora. Nenhuma chamada real ao ViaCEP. */

function viacep(body: unknown, status = 200) {
  return vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
}

describe("lista de cidades", () => {
  it("lista inicial da Valencia: 109 nomes no PR, sem repetição (depois de normalizar)", () => {
    const pr = SERVED_AREAS.find((a) => a.uf === "PR")!;
    expect(pr.transportadora).toBe("Valencia");
    expect(pr.cidades).toHaveLength(109);
    expect(new Set(pr.cidades.map(normalizeCity)).size).toBe(109);
    expect(servedAreasEnabled()).toBe(true);
  });

  it("acento e caixa não importam", () => {
    for (const nome of ["Maringá", "MARINGA", " maringa ", "Paiçandu", "PAIÇANDU", "Santo Antônio da Platina"]) {
      expect(servedAreaFor(nome, "pr")?.uf, nome).toBe("PR");
    }
  });

  it("cidade do PR fora da lista e outra UF não são atendidas", () => {
    expect(servedAreaFor("Cascavel", "PR")).toBeNull();
    expect(servedAreaFor("Maringá", "SC")).toBeNull();
    expect(servedAreaFor("", "PR")).toBeNull();
  });

  it("lista vazia desliga a regra", () => {
    expect(servedAreasEnabled([{ uf: "PR", transportadora: "X", cidades: [] }])).toBe(false);
  });
});

describe("conferência pelo CEP (servidor)", () => {
  it("cidade atendida, com a cidade e a UF vindas do ViaCEP", async () => {
    const fetchImpl = viacep({ localidade: "Maringá", uf: "PR", logradouro: "Av. Brasil", bairro: "Centro" });
    expect(await checkCoverage("87013-000", { fetchImpl })).toEqual({ status: "atendido", cidade: "Maringá", uf: "PR" });
    expect((fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0]?.[0]).toBe("https://viacep.com.br/ws/87013000/json/");
  });

  it("fora da lista: cidade do PR não atendida e outro estado", async () => {
    expect(await checkCoverage("85801000", { fetchImpl: viacep({ localidade: "Cascavel", uf: "PR" }) })).toEqual({ status: "fora", cidade: "Cascavel", uf: "PR" });
    expect(await checkCoverage("01310100", { fetchImpl: viacep({ localidade: "São Paulo", uf: "SP" }) })).toMatchObject({ status: "fora" });
  });

  it("CEP inválido, não encontrado ou consulta com falha: nunca libera", async () => {
    const fetchImpl = vi.fn() as unknown as typeof fetch;
    expect(await checkCoverage("1234", { fetchImpl })).toEqual({ status: "cep_invalido" });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(await checkCoverage("00000000", { fetchImpl: viacep({ erro: true }) })).toEqual({ status: "cep_invalido" });
    expect(await checkCoverage("87013000", { fetchImpl: viacep({}, 500) })).toEqual({ status: "erro" });
    const offline = vi.fn(async () => {
      throw new Error("timeout");
    }) as unknown as typeof fetch;
    expect(await checkCoverage("87013000", { fetchImpl: offline })).toEqual({ status: "erro" });
  });

  it("sem lista, a regra fica livre (vale só o painel)", async () => {
    expect(await checkCoverage("01310100", { areas: [] })).toEqual({ status: "livre" });
  });
});
