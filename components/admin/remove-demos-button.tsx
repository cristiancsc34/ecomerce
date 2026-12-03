"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { removeAllDemosFromStoreAction } from "@/lib/admin/actions/products";
import { Notice } from "@/components/ui/notice";
import { ConfirmButton } from "./confirm-dialog";

/** Tira todos os produtos de demonstração da vitrine de uma vez (issue #29). Só aparece para admin. */
export function RemoveDemosButton({ count }: { count: number }) {
  const router = useRouter();
  const [message, setMessage] = useState<{ tone: "success" | "danger"; text: string } | null>(null);

  return (
    <div className="mb-4 space-y-2 rounded-lg border border-line bg-white p-3">
      <p className="text-sm text-ink">
        {count === 1 ? "1 produto de demonstração aparece" : `${count} produtos de demonstração aparecem`} na loja, sem
        preço e sem compra. Quando os produtos reais entrarem, tire todos de uma vez.
      </p>
      <ConfirmButton
        label="Tirar demonstrações da loja"
        triggerVariant="secondary"
        title="Tirar todas as demonstrações da loja?"
        description="Eles voltam a ser rascunhos comuns, invisíveis para o cliente. Nada é apagado: preço, fotos e textos continuam como estão."
        confirmLabel="Tirar da loja"
        variant="primary"
        onConfirm={async () => {
          const result = await removeAllDemosFromStoreAction();
          if (!result.ok) return setMessage({ tone: "danger", text: result.error });
          setMessage({ tone: "success", text: `${result.data.count} produto(s) saíram da loja.` });
          router.refresh();
        }}
      />
      {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}
    </div>
  );
}
