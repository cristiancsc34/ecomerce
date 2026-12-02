import { parsePriceToCents } from "@/lib/catalog/money";
import { slugify } from "@/lib/catalog/slug";
import { FIRMNESS_LEVELS, SIZE_KEYS, type Firmness, type SizeKey } from "@/lib/catalog/types";
import { productSaveSchema, type ProductSaveInput } from "@/lib/validation/product";
import { parseCsv, toCsv } from "./csv";

/**
 * Importação do catálogo por planilha (CSV). Cada linha é um produto; linhas
 * seguidas com o mesmo produto (mesmo slug, ou mesmo nome quando o slug está
 * vazio) viram as variações dele (tamanho ou cor). Tudo entra como RASCUNHO:
 * nada é publicado e nada é inventado. Campo vazio fica vazio (e não aparece na
 * loja). Função pura: a mesma conferência roda no navegador (pré-visualização) e
 * no servidor (gravação).
 */

/** Colunas aceitas. A primeira grafia é a do modelo; as outras também valem. */
export const IMPORT_COLUMNS = {
  nome: ["nome", "produto", "name"],
  slug: ["slug", "endereco", "url"],
  categoria: ["categoria", "category"],
  resumo: ["resumo", "descricao_curta", "short_description"],
  descricao: ["descricao", "description"],
  preco: ["preco", "price"],
  preco_de: ["preco_de", "preco_anterior", "compare_at_price"],
  estoque: ["estoque", "stock"],
  sku: ["sku", "codigo"],
  altura_cm: ["altura_cm", "altura"],
  largura_cm: ["largura_cm", "largura"],
  profundidade_cm: ["profundidade_cm", "profundidade", "comprimento_cm", "comprimento"],
  peso_kg: ["peso_kg", "peso"],
  materiais: ["materiais", "material"],
  tecido: ["tecido"],
  firmeza: ["firmeza"],
  garantia: ["garantia"],
  cuidados: ["cuidados"],
  variacao: ["variacao", "variacao_nome"],
  variacao_tamanho: ["variacao_tamanho", "tamanho"],
  variacao_cor: ["variacao_cor", "cor_hex", "cor"],
  variacao_preco: ["variacao_preco"],
  variacao_estoque: ["variacao_estoque"],
  variacao_sku: ["variacao_sku"],
  variacao_largura_cm: ["variacao_largura_cm"],
  variacao_comprimento_cm: ["variacao_comprimento_cm"],
  fotos: ["fotos", "foto", "imagens"],
  fotos_alt: ["fotos_alt", "texto_alternativo", "alt"],
} as const;

export type ImportColumn = keyof typeof IMPORT_COLUMNS;

/** Ordem do modelo de planilha. */
export const TEMPLATE_COLUMNS = Object.keys(IMPORT_COLUMNS) as ImportColumn[];

/** Lista dentro de uma célula: separada por barra vertical. */
const LIST_SEPARATOR = "|";

export type ImportPhoto = { fileName: string; altText: string };

export type ImportProduct = {
  /** Linha da planilha onde o produto começa (1 = cabeçalho). */
  line: number;
  payload: ProductSaveInput;
  categoryName: string | null;
  photos: ImportPhoto[];
  /** Produto já cadastrado com o mesmo slug (rascunho): a importação atualiza. */
  existingId: string | null;
};

export type ImportIssue = { line: number; message: string };

export type ImportResult = {
  products: ImportProduct[];
  errors: ImportIssue[];
  warnings: ImportIssue[];
};

export type ImportCategory = { id: string; slug: string; name: string };
export type ImportExistingProduct = { id: string; slug: string; status: string };

export type ImportContext = {
  categories: ImportCategory[];
  existing: ImportExistingProduct[];
};

/** Limites para não travar a importação (catálogo de lançamento cabe com folga). */
export const MAX_IMPORT_ROWS = 1000;
export const MAX_IMPORT_PRODUCTS = 300;
export const MAX_PHOTOS_PER_PRODUCT = 12;

function normalizeKey(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function headerIndex(header: string[]): { index: Partial<Record<ImportColumn, number>>; unknown: string[] } {
  const index: Partial<Record<ImportColumn, number>> = {};
  const unknown: string[] = [];
  header.forEach((raw, i) => {
    const key = normalizeKey(raw);
    if (!key) return;
    const column = (Object.entries(IMPORT_COLUMNS) as [ImportColumn, readonly string[]][]).find(([, aliases]) => aliases.includes(key))?.[0];
    if (column && index[column] === undefined) index[column] = i;
    else if (!column) unknown.push(raw.trim());
  });
  return { index, unknown };
}

function list(value: string): string[] {
  return value
    .split(LIST_SEPARATOR)
    .map((v) => v.trim())
    .filter(Boolean);
}

type Cell = (column: ImportColumn) => string;

function numberOrError(cell: Cell, column: ImportColumn, label: string, max: number, issues: string[]): number | undefined {
  const raw = cell(column);
  if (!raw) return undefined;
  const n = Number(raw.replace(/\s|cm|kg/gi, "").replace(",", "."));
  if (!Number.isFinite(n) || n <= 0 || n > max) {
    issues.push(`${label}: "${raw}" não é um número entre 0 e ${max}.`);
    return undefined;
  }
  return n;
}

function intOrError(cell: Cell, column: ImportColumn, label: string, issues: string[]): number | null {
  const raw = cell(column);
  if (!raw) return null;
  if (!/^\d+$/.test(raw)) {
    issues.push(`${label}: "${raw}" precisa ser um número inteiro (0 ou mais).`);
    return null;
  }
  return Number(raw);
}

function priceOrError(cell: Cell, column: ImportColumn, label: string, issues: string[]): number | null {
  const raw = cell(column);
  if (!raw) return null;
  const cents = parsePriceToCents(raw);
  if (cents === null) issues.push(`${label}: "${raw}" não é um preço válido (use 1299,90).`);
  return cents;
}

/** Linha de exemplo do modelo: nunca é importada. */
const EXAMPLE_ROW = /^exemplo\b/i;

function findCategory(value: string, categories: ImportCategory[]): ImportCategory | null {
  const key = normalizeKey(value);
  return categories.find((c) => normalizeKey(c.slug) === key || normalizeKey(c.name) === key) ?? null;
}

function sizeOf(value: string): SizeKey | null | "invalid" {
  if (!value) return null;
  const key = slugify(value);
  return (SIZE_KEYS as readonly string[]).includes(key) ? (key as SizeKey) : "invalid";
}

function firmnessOf(value: string): Firmness | undefined | "invalid" {
  if (!value) return undefined;
  const key = slugify(value);
  return (FIRMNESS_LEVELS as readonly string[]).includes(key) ? (key as Firmness) : "invalid";
}

/**
 * Confere a planilha inteira e monta o que vai ser gravado. Nada é gravado
 * aqui. Um produto com erro não entra; os outros seguem.
 */
export function buildProductImport(csvText: string, context: ImportContext): ImportResult {
  const errors: ImportIssue[] = [];
  const warnings: ImportIssue[] = [];
  const rows = parseCsv(csvText);
  if (rows.length < 2) {
    return { products: [], errors: [{ line: 1, message: "A planilha está vazia: precisa do cabeçalho e de pelo menos um produto." }], warnings };
  }
  if (rows.length - 1 > MAX_IMPORT_ROWS) {
    return { products: [], errors: [{ line: 1, message: `A planilha tem ${rows.length - 1} linhas. O limite é ${MAX_IMPORT_ROWS} por vez: divida em partes.` }], warnings };
  }

  const { index, unknown } = headerIndex(rows[0]);
  if (index.nome === undefined) errors.push({ line: 1, message: 'Falta a coluna "nome" no cabeçalho.' });
  if (index.categoria === undefined) errors.push({ line: 1, message: 'Falta a coluna "categoria" no cabeçalho.' });
  if (errors.length) return { products: [], errors, warnings };
  if (unknown.length) warnings.push({ line: 1, message: `Colunas ignoradas (nome não reconhecido): ${unknown.join(", ")}.` });

  type Group = { line: number; slug: string; rows: { line: number; cell: Cell }[] };
  const groups: Group[] = [];
  const bySlug = new Map<string, Group>();

  rows.slice(1).forEach((row, i) => {
    const line = i + 2;
    const cell: Cell = (column) => {
      const at = index[column];
      return at === undefined ? "" : (row[at] ?? "").trim();
    };
    const name = cell("nome");
    if (!name) {
      errors.push({ line, message: "Linha sem nome do produto." });
      return;
    }
    if (EXAMPLE_ROW.test(name)) {
      errors.push({ line, message: `"${name}" é uma linha de exemplo do modelo. Apague essa linha antes de importar.` });
      return;
    }
    const slug = cell("slug") ? slugify(cell("slug")) : slugify(name);
    const group = bySlug.get(slug);
    if (group) group.rows.push({ line, cell });
    else {
      const created = { line, slug, rows: [{ line, cell }] };
      bySlug.set(slug, created);
      groups.push(created);
    }
  });

  if (groups.length > MAX_IMPORT_PRODUCTS) {
    return { products: [], errors: [{ line: 1, message: `São ${groups.length} produtos. O limite é ${MAX_IMPORT_PRODUCTS} por vez: divida em partes.` }], warnings };
  }

  const products: ImportProduct[] = [];
  const fileNames = new Map<string, number>();

  for (const group of groups) {
    const issues: string[] = [];
    const first = group.rows[0].cell;
    const name = first("nome");

    const categoryValue = first("categoria");
    const category = categoryValue ? findCategory(categoryValue, context.categories) : null;
    if (!categoryValue) issues.push("Informe a categoria.");
    else if (!category) {
      issues.push(`Categoria "${categoryValue}" não existe. Use uma destas: ${context.categories.map((c) => c.name).join(", ")} (ou crie no painel, em Categorias).`);
    }

    const existing = context.existing.find((p) => p.slug === group.slug) ?? null;
    if (existing && existing.status !== "draft") {
      issues.push(`Já existe um produto "${group.slug}" fora do rascunho. Para não mexer no que está na loja, edite esse pelo painel ou use outro slug.`);
    }

    const variants: ProductSaveInput["variants"] = [];
    // Uma variação com erro barra o produto inteiro (senão ele entraria pela metade).
    let variantFailed = false;
    const hasVariants = group.rows.some((r) => r.cell("variacao") || r.cell("variacao_tamanho") || r.cell("variacao_cor"));
    if (hasVariants) {
      for (const { line, cell } of group.rows) {
        const vIssues: string[] = [];
        const size = sizeOf(cell("variacao_tamanho"));
        if (size === "invalid") vIssues.push(`Tamanho "${cell("variacao_tamanho")}" não existe. Use: ${SIZE_KEYS.join(", ")}.`);
        const color = cell("variacao_cor");
        if (color && !/^#[0-9A-Fa-f]{6}$/.test(color)) vIssues.push(`Cor "${color}" precisa estar no formato #RRGGBB (ex.: #2F3E62).`);
        const vName = cell("variacao") || (size && size !== "invalid" ? size : "");
        if (!vName) vIssues.push("Variação sem nome (coluna variacao).");
        const price = priceOrError(cell, "variacao_preco", "Preço da variação", vIssues);
        if (price === null && !cell("variacao_preco")) vIssues.push("Variação sem preço (coluna variacao_preco). Toda variação precisa de preço.");
        const stock = intOrError(cell, "variacao_estoque", "Estoque da variação", vIssues);
        const widthCm = numberOrError(cell, "variacao_largura_cm", "Largura da variação", 400, vIssues) ?? null;
        const lengthCm = numberOrError(cell, "variacao_comprimento_cm", "Comprimento da variação", 400, vIssues) ?? null;
        if (vIssues.length) {
          for (const m of vIssues) errors.push({ line, message: `${name}: ${m}` });
          variantFailed = true;
          continue;
        }
        variants.push({
          name: vName,
          sku: cell("variacao_sku") || null,
          priceCents: price!,
          stockQuantity: stock,
          size: size === "invalid" ? null : size,
          widthCm,
          lengthCm,
          colorHex: color || null,
        });
      }
    } else if (group.rows.length > 1) {
      issues.push(`Aparece em ${group.rows.length} linhas sem coluna de variação. Use uma linha por produto, ou preencha "variacao" em cada linha.`);
    }

    const priceCents = priceOrError(first, "preco", "Preço", issues);
    const compareAtPriceCents = priceOrError(first, "preco_de", "Preço de", issues);
    const stockQuantity = intOrError(first, "estoque", "Estoque", issues);
    const heightCm = numberOrError(first, "altura_cm", "Altura", 300, issues);
    const widthCm = numberOrError(first, "largura_cm", "Largura", 400, issues);
    const lengthCm = numberOrError(first, "profundidade_cm", "Profundidade", 400, issues);
    const weightKg = numberOrError(first, "peso_kg", "Peso", 500, issues);
    const firmness = firmnessOf(first("firmeza"));
    if (firmness === "invalid") issues.push(`Firmeza "${first("firmeza")}" não existe. Use: ${FIRMNESS_LEVELS.join(", ")}.`);

    const materials = list(first("materiais"));
    const care = list(first("cuidados"));
    const payload = {
      name,
      slug: group.slug,
      shortDescription: first("resumo") || null,
      description: first("descricao") || null,
      categoryId: category?.id ?? null,
      priceCents: hasVariants ? null : priceCents,
      compareAtPriceCents: hasVariants ? null : compareAtPriceCents,
      sku: first("sku") || null,
      stockQuantity: hasVariants ? null : stockQuantity,
      dimensions: {
        ...(heightCm ? { heightCm } : {}),
        ...(widthCm ? { widthCm } : {}),
        ...(lengthCm ? { lengthCm } : {}),
        ...(weightKg ? { weightKg } : {}),
      },
      attributes: {
        ...(firmness && firmness !== "invalid" ? { firmness } : {}),
        ...(materials.length ? { materials } : {}),
        ...(first("tecido") ? { fabric: first("tecido") } : {}),
        ...(first("garantia") ? { warranty: first("garantia") } : {}),
        ...(care.length ? { care } : {}),
      },
      faq: [],
      seoTitle: null,
      seoDescription: null,
      variants,
    };

    const parsed = productSaveSchema.safeParse(payload);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) issues.push(`${issue.path.join(".") || "produto"}: ${issue.message}`);
    }

    const photoFiles = list(first("fotos"));
    const photoAlts = list(first("fotos_alt"));
    if (photoFiles.length > MAX_PHOTOS_PER_PRODUCT) issues.push(`São ${photoFiles.length} fotos; o limite é ${MAX_PHOTOS_PER_PRODUCT} por produto.`);
    // Toda foto precisa de texto alternativo descritivo, escrito na planilha (nada é preenchido sozinho).
    if (photoFiles.length && photoAlts.length < photoFiles.length) {
      issues.push(
        photoAlts.length
          ? `São ${photoFiles.length} fotos e ${photoAlts.length} textos alternativos. Escreva um texto em "fotos_alt" para cada foto, na mesma ordem, separados por |.`
          : `Fotos sem texto alternativo. Preencha "fotos_alt" descrevendo cada foto, na mesma ordem, separados por | (ex.: "Poltrona azul vista de frente").`,
      );
    }
    const photos = photoFiles.slice(0, MAX_PHOTOS_PER_PRODUCT).map((fileName, n) => ({ fileName, altText: photoAlts[n] ?? "" }));
    photoAlts.forEach((alt, n) => {
      if (alt.length < 5) issues.push(`Texto alternativo da foto ${n + 1} ("${alt}") é curto demais: descreva a foto em pelo menos 5 letras.`);
    });
    for (const photo of photos) {
      const key = photo.fileName.toLowerCase();
      if (fileNames.has(key)) issues.push(`A foto "${photo.fileName}" já foi usada na linha ${fileNames.get(key)}. Cada arquivo vai para um produto só.`);
      else fileNames.set(key, group.line);
    }

    if (variantFailed) {
      for (const m of issues) errors.push({ line: group.line, message: `${name}: ${m}` });
      continue;
    }
    if (issues.length || !parsed.success) {
      for (const m of issues) errors.push({ line: group.line, message: `${name}: ${m}` });
      continue;
    }

    if (!hasVariants && priceCents === null) warnings.push({ line: group.line, message: `${name}: sem preço. Entra como rascunho, mas só pode ser publicado com preço.` });
    if (!payload.description) warnings.push({ line: group.line, message: `${name}: sem descrição. Só pode ser publicado com descrição.` });
    if (!photos.length) warnings.push({ line: group.line, message: `${name}: sem foto. Envie as fotos depois, na página do produto.` });
    if (existing) warnings.push({ line: group.line, message: `${name}: já existe como rascunho e vai ser atualizado.` });

    products.push({ line: group.line, payload: parsed.data, categoryName: category?.name ?? null, photos, existingId: existing?.id ?? null });
  }

  return { products, errors: errors.sort((a, b) => a.line - b.line), warnings: warnings.sort((a, b) => a.line - b.line) };
}

/** Modelo de planilha: cabeçalho e dois exemplos (um com variações), apagáveis. */
export function productImportTemplate(): string {
  const header = [...TEMPLATE_COLUMNS];
  const blank = (values: Partial<Record<ImportColumn, string>>) => header.map((c) => values[c] ?? "");
  return toCsv([
    header,
    // Linhas de exemplo só com o formato: sem preço, estoque, medida ou material (nada inventado).
    // A conferência recusa qualquer linha cujo nome comece com "EXEMPLO".
    blank({
      nome: "EXEMPLO Poltrona (apague esta linha)",
      categoria: "Cadeiras e poltronas",
      resumo: "Resumo curto que aparece na lista",
      descricao: "Descrição completa, só com dados confirmados pelo fabricante.",
      fotos: "poltrona-frente.jpg|poltrona-lado.jpg",
      fotos_alt: "Poltrona vista de frente|Poltrona vista de lado",
    }),
    blank({ nome: "EXEMPLO Colchão (apague estas linhas)", categoria: "Colchões", variacao: "Casal", variacao_tamanho: "casal", fotos: "colchao.jpg", fotos_alt: "Colchão visto de cima" }),
    blank({ nome: "EXEMPLO Colchão (apague estas linhas)", categoria: "Colchões", variacao: "Queen", variacao_tamanho: "queen" }),
  ]);
}
