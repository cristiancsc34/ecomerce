"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { changeStatusAction } from "@/lib/admin/actions/products";
import type { ProductStatus } from "@/lib/catalog/types";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "./confirm-dialog";

/**
 * Ação rápida da lista de produtos (issue #16): "Publicar na loja" ou "Tirar da loja", com confirmação.
 * Só aparece para administradores (a página não renderiza para o editor, e a ação do servidor confere de novo).
 * O que falta para publicar vem de `publishIssues`, a mesma regra do editor; nada é preenchido sozinho.
 */
export function ListPublishButton({
  productId,
  productName,
  status,
  issues,
}: {
  productId: string;
  productName: string;
  status: ProductStatus;
  /** Mensagens de `publishIssues(product)`. Vazia = pode publicar. */
  issues: string[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<{ message: string; issues: string[] } | null>(null);
  const missingId = useId();

  function change(to: ProductStatus) {
    setError(null);
    startTransition(async () => {
      const result = await changeStatusAction(productId, to);
      if (!result.ok) {
        setError({ message: result.error, issues: Object.values(result.fieldErrors ?? {}) });
        return;
      }
      router.refresh();
    });
  }

  if (status === "archived") return null;

  const errorBlock = error ? (
    <div role="alert" className="text-sm font-medium text-danger">
      <p>{error.message}</p>
      {error.issues.length ? (
        <ul className="list-disc pl-5 font-normal">
          {error.issues.map((i) => (
            <li key={i}>{i}</li>
          ))}
        </ul>
      ) : null}
    </div>
  ) : null;

  if (status === "published") {
    return (
      <div className="space-y-1" data-testid="acao-loja">
        <ConfirmButton
          label="Tirar da loja"
          size="sm"
          disabled={pending}
          title={`Tirar “${productName}” da loja?`}
          description="O produto volta para rascunho e deixa de aparecer para os visitantes. Links compartilhados passarão a mostrar “não encontrado”. Nada é apagado."
          confirmLabel="Tirar da loja"
          onConfirm={() => change("draft")}
        />
        {errorBlock}
      </div>
    );
  }

  if (issues.length) {
    return (
      <div className="space-y-1" data-testid="acao-loja">
        <Button variant="secondary" size="sm" disabled aria-describedby={missingId}>
          Publicar na loja
        </Button>
        <div id={missingId} className="text-sm text-muted">
          <p className="font-medium text-ink">Falta para publicar:</p>
          <ul className="list-disc pl-5">
            {issues.map((i) => (
              <li key={i}>{i}</li>
            ))}
          </ul>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-1" data-testid="acao-loja">
      <ConfirmButton
        label="Publicar na loja"
        triggerVariant="primary"
        variant="primary"
        size="sm"
        disabled={pending}
        title={`Publicar “${productName}” na loja?`}
        description="O produto ficará visível para todos os visitantes, com os dados e fotos atuais."
        requireCheck="Confirmo que preço, medidas, especificações e fotos foram verificados."
        confirmLabel="Publicar agora"
        onConfirm={() => change("published")}
      />
      {errorBlock}
    </div>
  );
}
