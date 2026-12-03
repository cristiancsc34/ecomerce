/**
 * Cidades atendidas (issue #28): frete grátis para o cliente nelas, compra
 * bloqueada fora delas. Para mudar a área atendida, edite só esta lista (uma
 * cidade por linha; acento e maiúsculas não importam). Lista vazia desliga o
 * bloqueio e a loja volta a usar só as formas de entrega do painel.
 *
 * Lista inicial: Valencia (Maringá), UF PR, 109 nomes, recebida em 20/11/2026.
 * Pontos em aberto com o Cristian: Curitiba entra? A lista certa tem 105 ou 109
 * municípios? Nome que não é município oficial (ex.: "Porto Sao Jose") pode
 * nunca bater com o CEP.
 */

export type ServedArea = {
  uf: string;
  /** Quem entrega (para o painel e para a documentação). */
  transportadora: string;
  cidades: readonly string[];
};

export const SERVED_AREAS: readonly ServedArea[] = [
  {
    uf: "PR",
    transportadora: "Valencia",
    cidades: [
      "Abatia",
      "Adhemar de Barros",
      "Alto Parana",
      "Amapora",
      "Andira",
      "Aparecida do Ivai",
      "Apucarana",
      "Arapongas",
      "Arapua",
      "Ariranha do Ivai",
      "Astorga",
      "Bandeirantes",
      "Barra do Jacare",
      "Bom Sucesso",
      "Borrazopolis",
      "California",
      "Cambara",
      "Cambe",
      "Cambira",
      "Campo Mourao",
      "Candido de Abreu",
      "Carlopolis",
      "Cianorte",
      "Colorado",
      "Congonhinhas",
      "Conselheiro Mairinck",
      "Cruzmaltina",
      "Curitiba",
      "Curiuva",
      "Diamante do Norte",
      "Engenheiro Beltrao",
      "Faxinal",
      "Figueira",
      "Godoy Moreira",
      "Grandes Rios",
      "Guairaca",
      "Guapirama",
      "Ibaiti",
      "Ibipora",
      "Iguaracu",
      "Itambaraca",
      "Itauna do Sul",
      "Ivaipora",
      "Jaboti",
      "Jacarezinho",
      "Jandaia do Sul",
      "Japira",
      "Jardim Alegre",
      "Jataizinho",
      "Joaquim Tavora",
      "Jundiai do Sul",
      "Kalore",
      "Lidianopolis",
      "Loanda",
      "Londrina",
      "Lunardelli",
      "Mandaguacu",
      "Mandaguari",
      "Manoel Ribas",
      "Marialva",
      "Marilandia do Sul",
      "Marilena",
      "Maringa",
      "Marumbi",
      "Maua da Serra",
      "Nova Esperanca",
      "Nova Fatima",
      "Nova Londrina",
      "Novo Itacolomi",
      "Paicandu",
      "Paranacity",
      "Paranavai",
      "Peabiru",
      "Pinhalao",
      "Pitanga",
      "Planaltina do Parana",
      "Porto Rico",
      "Porto Sao Jose",
      "Quatigua",
      "Querencia do Norte",
      "Ribeirao Claro",
      "Ribeirao do Pinhal",
      "Rio Bom",
      "Rio Branco do Ivai",
      "Rolandia",
      "Rosario do Ivai",
      "Sabaudia",
      "Salto do Itarare",
      "Santa Amelia",
      "Santa Cruz de Monte Castelo",
      "Santa Isabel do Ivai",
      "Santa Monica",
      "Santana do Itarare",
      "Santo Antonio da Platina",
      "Santo Antonio do Paraiso",
      "Sao Joao do Ivai",
      "Sao Jose da Boa Vista",
      "Sao Jose do Ivai",
      "Sao Pedro do Ivai",
      "Sao Pedro do Parana",
      "Sapopema",
      "Sarandi",
      "Siqueira Campos",
      "Tamarana",
      "Tapejara",
      "Terra Rica",
      "Tomazina",
      "Umuarama",
      "Wenceslau Braz",
    ],
  },
];

/** Selo na ficha do produto e na sacola enquanto houver cidade atendida. */
export const SERVED_AREAS_BADGE = "Frete grátis para cidades atendidas no Paraná";

/** "Maringá", "MARINGA" e " maringa " viram a mesma chave. */
export function normalizeCity(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** A área atendida está ligada? (lista com pelo menos uma cidade) */
export function servedAreasEnabled(areas: readonly ServedArea[] = SERVED_AREAS): boolean {
  return areas.some((a) => a.cidades.length > 0);
}

/** A cidade (com a UF) é atendida? Devolve a área ou null. */
export function servedAreaFor(cidade: string, uf: string, areas: readonly ServedArea[] = SERVED_AREAS): ServedArea | null {
  const city = normalizeCity(cidade);
  const state = uf.trim().toUpperCase();
  if (!city || !state) return null;
  return areas.find((a) => a.uf.toUpperCase() === state && a.cidades.some((c) => normalizeCity(c) === city)) ?? null;
}
