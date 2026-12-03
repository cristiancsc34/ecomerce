import type { Metadata } from "next";
import Link from "next/link";
import { loadImportContextData } from "@/lib/admin/import-data";
import { requireStaffPage } from "@/lib/auth/staff";
import { ProductImport } from "@/components/admin/product-import";
import { PageHeader } from "@/components/admin/ui";

export const metadata: Metadata = { title: "Importar produtos" };

export default async function ImportProductsPage() {
  await requireStaffPage("editor", "itens");
  const context = await loadImportContextData();
  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/admin/produtos" className="link inline-flex min-h-11 items-center text-sm">
        ← Produtos
      </Link>
      <div className="mt-3">
        <PageHeader
          title="Importar produtos por planilha"
          subtitle="Todos entram como rascunho. Nada vai para a loja antes de você conferir e publicar."
        />
      </div>
      <ProductImport context={context} />
    </div>
  );
}
