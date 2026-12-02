import { describe, expect, it } from "vitest";
import { detectDelimiter, parseCsv, toCsv } from "@/lib/import/csv";
import { buildProductImport, productImportTemplate, TEMPLATE_COLUMNS, type ImportContext } from "@/lib/import/products";

const CATEGORIAS: ImportContext["categories"] = [
  { id: "00000000-0000-4000-8000-0000000000c1", slug: "colchoes", name: "Colchões" },
  { id: "00000000-0000-4000-8000-0000000000c2", slug: "cadeiras", name: "Cadeiras e poltronas" },
];
const ctx = (existing: ImportContext["existing"] = []): ImportContext => ({ categories: CATEGORIAS, existing });

describe("leitor de CSV", () => {
  it("ponto e vírgula do Excel, aspas, quebra de linha dentro da célula e BOM", () => {
    const text = '﻿nome;descricao\r\n"Sofá ""Retrô""";"linha 1\nlinha 2"\r\n\r\n';
    expect(detectDelimiter(text)).toBe(";");
    expect(parseCsv(text)).toEqual([
      ["nome", "descricao"],
      ['Sofá "Retrô"', "linha 1\nlinha 2"],
    ]);
  });

  it("vírgula do Google Planilhas e ida e volta com toCsv", () => {
    const rows = [["a", "b;c"], ['x"y', "1,5"]];
    expect(parseCsv(toCsv(rows))).toEqual(rows);
    expect(detectDelimiter("nome,preco\nA,10")).toBe(",");
  });
});

describe("importação de produtos", () => {
  it("o modelo da planilha só mostra o formato: sem preço, estoque, medida ou material, e não é importado", () => {
    const rows = parseCsv(productImportTemplate());
    expect(rows[0][0]).toBe("nome");
    expect(TEMPLATE_COLUMNS[0]).toBe("nome");
    const col = (name: string) => rows[0].indexOf(name);
    for (const row of rows.slice(1)) {
      for (const c of ["preco", "preco_de", "estoque", "variacao_preco", "variacao_estoque", "altura_cm", "largura_cm", "profundidade_cm", "peso_kg", "materiais", "tecido"]) {
        if (col(c) >= 0) expect(row[col(c)] ?? "").toBe("");
      }
    }
    // Importar o modelo sem apagar os exemplos não grava nada.
    const r = buildProductImport(productImportTemplate(), ctx());
    expect(r.products).toEqual([]);
    expect(r.errors).toHaveLength(3);
    expect(r.errors.every((e) => /linha de exemplo/.test(e.message))).toBe(true);
  });

  it("produto simples e produto com variações, com fotos e textos alternativos", () => {
    const csv = [
      "nome;categoria;preco;estoque;altura_cm;materiais;fotos;fotos_alt;variacao;variacao_tamanho;variacao_preco;variacao_estoque",
      "Poltrona Teste;Cadeiras e poltronas;100,50;3;95;Mat A|Mat B;a.jpg|b.jpg;Poltrona de frente|Poltrona de lado;;;;",
      "Colchão Teste;Colchões;;;;;c.jpg;Colchão visto de cima;Casal;casal;200;5",
      "Colchão Teste;Colchões;;;;;;;Queen;queen;300;2",
    ].join("\n");
    const r = buildProductImport(csv, ctx());
    expect(r.errors).toEqual([]);
    const [poltrona, colchao] = r.products;
    expect(poltrona.payload).toMatchObject({
      slug: "poltrona-teste",
      categoryId: CATEGORIAS[1].id,
      priceCents: 10050,
      stockQuantity: 3,
      dimensions: { heightCm: 95 },
      attributes: { materials: ["Mat A", "Mat B"] },
    });
    expect(poltrona.photos).toEqual([
      { fileName: "a.jpg", altText: "Poltrona de frente" },
      { fileName: "b.jpg", altText: "Poltrona de lado" },
    ]);
    expect(colchao.payload.priceCents).toBeNull();
    expect(colchao.payload.variants.map((v) => [v.name, v.size, v.priceCents, v.stockQuantity])).toEqual([
      ["Casal", "casal", 20000, 5],
      ["Queen", "queen", 30000, 2],
    ]);
  });

  it("linha que começa com EXEMPLO é recusada, mesmo com outra caixa", () => {
    const r = buildProductImport("nome;categoria\nexemplo mesa;colchoes\nMesa Real;colchoes\n", ctx());
    expect(r.products.map((p) => p.payload.name)).toEqual(["Mesa Real"]);
    expect(r.errors[0]).toMatchObject({ line: 2 });
    expect(r.errors[0].message).toMatch(/linha de exemplo/);
  });

  it("foto sem texto alternativo é erro (nada é preenchido sozinho)", () => {
    const semAlt = buildProductImport("nome;categoria;fotos\nMesa;colchoes;x.jpg\n", ctx());
    expect(semAlt.products).toEqual([]);
    expect(semAlt.errors[0].message).toMatch(/Fotos sem texto alternativo/);
    const faltaUm = buildProductImport("nome;categoria;fotos;fotos_alt\nMesa;colchoes;x.jpg|y.jpg;Mesa de frente\n", ctx());
    expect(faltaUm.products).toEqual([]);
    expect(faltaUm.errors[0].message).toMatch(/2 fotos e 1 textos/);
    const curto = buildProductImport("nome;categoria;fotos;fotos_alt\nMesa;colchoes;x.jpg;Mesa\n", ctx());
    expect(curto.errors[0].message).toMatch(/curto demais/);
  });

  it("cabeçalho com acento e maiúscula também vale; coluna desconhecida vira aviso", () => {
    const r = buildProductImport("Nome;Categoria;Preço;Observação\nMesa;colchoes;100\n", ctx());
    expect(r.errors).toEqual([]);
    expect(r.products[0].payload.priceCents).toBe(10000);
    expect(r.warnings[0].message).toMatch(/Observação/);
  });

  it("sem dado não inventa nada: sem preço, descrição e foto entra como rascunho com avisos", () => {
    const r = buildProductImport("nome;categoria\nCadeira Preta;Cadeiras e poltronas\n", ctx());
    expect(r.errors).toEqual([]);
    expect(r.products[0].payload).toMatchObject({ priceCents: null, description: null, dimensions: {}, attributes: {} });
    expect(r.warnings.map((w) => w.message).join(" ")).toMatch(/sem preço[\s\S]*sem descrição[\s\S]*sem foto/);
  });

  it("relatório de erros com a linha: categoria, preço, medida, tamanho e cor", () => {
    const csv = [
      "nome;categoria;preco;altura_cm;variacao;variacao_tamanho;variacao_cor;variacao_preco",
      "Sofá;Sofás;;;;;;",
      "Poltrona;cadeiras;12,345;;;;;",
      "Banco;cadeiras;10;9999;;;;",
      "Colchão X;colchoes;;;Casal;gigante;;100",
      "Colchão X;colchoes;;;Bege;;bege;100",
      "Colchão X;colchoes;;;Azul;;#2F3E62;",
    ].join("\n");
    const r = buildProductImport(csv, ctx());
    expect(r.products).toEqual([]);
    const byLine = (line: number) => r.errors.filter((e) => e.line === line).map((e) => e.message).join(" ");
    expect(byLine(2)).toMatch(/Categoria "Sofás" não existe/);
    expect(byLine(3)).toMatch(/Preço: "12,345" não é um preço válido/);
    expect(byLine(4)).toMatch(/Altura: "9999"/);
    expect(byLine(5)).toMatch(/Tamanho "gigante" não existe/);
    expect(byLine(6)).toMatch(/#RRGGBB/);
    expect(byLine(7)).toMatch(/Variação sem preço/);
  });

  it("um produto com erro não impede os outros", () => {
    const r = buildProductImport("nome;categoria\nBom;colchoes\nRuim;inexistente\n", ctx());
    expect(r.products.map((p) => p.payload.name)).toEqual(["Bom"]);
    expect(r.errors).toHaveLength(1);
  });

  it("slug que já existe: rascunho é atualizado; publicado é recusado", () => {
    const draft = buildProductImport("nome;categoria\nPoltrona Azul;cadeiras\n", ctx([{ id: "p1", slug: "poltrona-azul", status: "draft" }]));
    expect(draft.products[0].existingId).toBe("p1");
    expect(draft.warnings.map((w) => w.message).join(" ")).toMatch(/vai ser atualizado/);
    const published = buildProductImport("nome;categoria\nPoltrona Azul;cadeiras\n", ctx([{ id: "p1", slug: "poltrona-azul", status: "published" }]));
    expect(published.products).toEqual([]);
    expect(published.errors[0].message).toMatch(/fora do rascunho/);
  });

  it("mesmo produto em duas linhas sem variação é erro; a mesma foto em dois produtos também", () => {
    expect(buildProductImport("nome;categoria\nMesa A;colchoes\nMesa A;colchoes\n", ctx()).errors[0].message).toMatch(/2 linhas/);
    const r = buildProductImport("nome;categoria;fotos;fotos_alt\nMesa A;colchoes;x.jpg;Mesa A de frente\nMesa B;colchoes;X.JPG;Mesa B de frente\n", ctx());
    expect(r.errors[0].message).toMatch(/já foi usada na linha 2/);
  });

  it("planilha vazia ou sem as colunas obrigatórias", () => {
    expect(buildProductImport("", ctx()).errors[0].message).toMatch(/vazia/);
    expect(buildProductImport("produto;preco\nA;10\n", ctx()).errors[0].message).toMatch(/categoria/);
  });
});
