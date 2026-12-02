import "server-only";
import { requireStaffAction } from "@/lib/auth/staff";
import type { ImportContext } from "@/lib/import/products";
import { createSessionClient } from "@/lib/supabase/server";
import { listAdminCategories } from "./data";

/** Produtos que a planilha pode atualizar (pelo slug). */
export async function loadImportContextData(): Promise<ImportContext> {
  await requireStaffAction("editor", "itens");
  const supabase = await createSessionClient();
  const [categories, { data, error }] = await Promise.all([
    listAdminCategories(),
    supabase.from("products").select("id,slug,status").limit(5000),
  ]);
  if (error) throw new Error("Falha ao carregar os produtos.");
  return {
    categories: categories.map((c) => ({ id: c.id, slug: c.slug, name: c.name })),
    existing: ((data ?? []) as { id: string; slug: string; status: string }[]).map((p) => ({ id: p.id, slug: p.slug, status: p.status })),
  };
}

