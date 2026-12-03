"use server";

import { updateTag } from "next/cache";
import { AuthorizationError, requireStaffAction } from "@/lib/auth/staff";
import { CATALOG_TAG } from "@/lib/catalog/queries";
import { buildProductImport, type ImportIssue, type ImportPhoto } from "@/lib/import/products";
import { createSessionClient } from "@/lib/supabase/server";
import { loadImportContextData } from "../import-data";
import { friendlyDbError } from "../errors";
import type { ActionResult } from "../types";

/** Planilha maior que isso não é de catálogo de lançamento (fotos vão à parte). */
const MAX_CSV_CHARS = 2_000_000;

export type ImportedProduct = { line: number; id: string; name: string; slug: string; updated: boolean; photos: ImportPhoto[] };

export type ImportOutcome = {
  imported: ImportedProduct[];
  errors: ImportIssue[];
  warnings: ImportIssue[];
};

/**
 * Grava a planilha conferida: cada produto vira (ou atualiza) um RASCUNHO pela
 * mesma função do banco que o editor usa (`save_product`), com as mesmas regras.
 * Nada é publicado. As fotos são enviadas depois, uma a uma, pelo navegador
 * (cada envio passa pela validação normal de mídia).
 */
export async function importProductsAction(csvText: string): Promise<ActionResult<ImportOutcome>> {
  try {
    await requireStaffAction("editor", "itens");
  } catch (e) {
    return { ok: false, error: e instanceof AuthorizationError ? e.message : "Sem permissão." };
  }
  if (typeof csvText !== "string" || !csvText.trim()) return { ok: false, error: "Envie a planilha em CSV." };
  if (csvText.length > MAX_CSV_CHARS) return { ok: false, error: "A planilha é grande demais. Divida em partes." };

  let context;
  try {
    context = await loadImportContextData();
  } catch {
    return { ok: false, error: "Não foi possível ler o catálogo agora. Tente de novo." };
  }

  // A conferência roda de novo aqui: o que vale é o servidor, não a prévia do navegador.
  const result = buildProductImport(csvText, context);
  const supabase = await createSessionClient();
  const imported: ImportedProduct[] = [];
  const errors = [...result.errors];

  for (const product of result.products) {
    const { data, error } = await supabase.rpc("save_product", { p_product_id: product.existingId, p_data: product.payload });
    if (error || typeof data !== "string") {
      errors.push({ line: product.line, message: `${product.payload.name}: ${friendlyDbError(error, "não foi possível gravar.")}` });
      continue;
    }
    imported.push({
      line: product.line,
      id: data,
      name: product.payload.name,
      slug: product.payload.slug,
      updated: product.existingId !== null,
      photos: product.photos,
    });
  }

  if (imported.length) updateTag(CATALOG_TAG);
  return { ok: true, data: { imported, errors: errors.sort((a, b) => a.line - b.line), warnings: result.warnings } };
}
