"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { brand, hasAnyContact } from "@/config/brand";
import { isSupabaseConfigured } from "@/config/site";
import { cart, useCartItems } from "@/lib/cart/store";
import { MAX_QUANTITY_PER_LINE, type CartItem, type CartQuote } from "@/lib/cart/types";
import { formatPrice } from "@/lib/catalog/money";
import { useHydrated } from "@/lib/use-hydrated";
import { ShippingEstimate } from "@/components/checkout/shipping-options";
import { DEMO_PRICE_LABEL } from "@/components/product/price";
import { Button, ButtonLink } from "@/components/ui/button";
import { BagIcon, MinusIcon, PlusIcon, TrashIcon } from "@/components/ui/icons";
import { Skeleton } from "@/components/ui/misc";
import { Notice } from "@/components/ui/notice";

type State =
  | { status: "loading" }
  | { status: "ready"; quote: CartQuote }
  | { status: "error"; message: string };

const key = (items: CartItem[]) => JSON.stringify(items);

/** Item tirado da sacola, guardado para o "Desfazer" (só ids e quantidade; o valor volta recalculado pela loja). */
type Removed = { productId: string; variantId: string | null; quantity: number; name: string };

/** Por quanto tempo o aviso com "Desfazer" fica na tela. */
const UNDO_MS = 8000;

/** Pedido pelo site precisa do Supabase (variáveis públicas, iguais no servidor e no navegador). */
const SITE_CHECKOUT_ENABLED = isSupabaseConfigured();

export function CartView() {
  const hydrated = useHydrated();
  const items = useCartItems();
  const [state, setState] = useState<State>({ status: "loading" });
  const requestId = useRef(0);
  const itemsKey = key(items);
  const [removed, setRemoved] = useState<Removed | null>(null);

  // O aviso com "Desfazer" some sozinho depois de alguns segundos.
  useEffect(() => {
    if (!removed) return;
    const t = setTimeout(() => setRemoved(null), UNDO_MS);
    return () => clearTimeout(t);
  }, [removed]);

  const removeLine = (line: Removed) => {
    setRemoved(line);
    cart.remove(line.productId, line.variantId);
  };

  const undoNotice = removed ? (
    <UndoNotice
      key={`${removed.productId}:${removed.variantId}`}
      name={removed.name}
      onUndo={() => {
        // Devolve o item com a mesma quantidade; preço e disponibilidade são conferidos de novo pela loja.
        cart.add(removed.productId, removed.variantId, removed.quantity);
        setRemoved(null);
      }}
    />
  ) : null;

  const fetchQuote = useCallback(async (current: CartItem[]) => {
    const id = ++requestId.current;
    try {
      const res = await fetch("/api/cart/quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: current }),
      });
      const data = await res.json();
      if (id !== requestId.current) return;
      if (!res.ok) {
        setState({ status: "error", message: data?.error ?? "Não foi possível atualizar os valores." });
        return;
      }
      const quote = data as CartQuote;
      setState({ status: "ready", quote });
      // Remove do navegador o que o servidor não aceitou (sem preço, indisponível…).
      if (key(quote.normalizedItems) !== key(current)) cart.replace(quote.normalizedItems);
    } catch {
      if (id !== requestId.current) return;
      setState({ status: "error", message: "Sem conexão com a loja. Verifique sua internet e tente de novo." });
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const current = JSON.parse(itemsKey) as CartItem[];
    if (!current.length) return;
    const t = setTimeout(() => void fetchQuote(current), 150);
    return () => clearTimeout(t);
  }, [hydrated, itemsKey, fetchQuote]);

  if (!hydrated) return <CartSkeleton />;

  if (!items.length) {
    // Só mostra avisos quando foi o servidor que esvaziou a sacola (itens inválidos).
    const serverRemoved = state.status === "ready" && state.quote.lines.length === 0 ? state.quote.issues : [];
    return (
      <div className="animate-surgir space-y-5">
        {undoNotice}
        {serverRemoved.length ? <Issues issues={serverRemoved} /> : null}
        <div className="flex flex-col items-center rounded-lg bg-white px-6 py-12 text-center">
          <span className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-pale-blue text-air-blue-ink">
            <BagIcon className="h-8 w-8" />
          </span>
          <h2 className="text-xl font-semibold">Sua sacola está vazia</h2>
          <p className="mt-2 max-w-sm text-muted">Escolha um produto e ele aparece aqui, com o valor calculado pela loja.</p>
          <ButtonLink href="/produtos" className="mt-6">
            Ver produtos
          </ButtonLink>
        </div>
      </div>
    );
  }

  if (state.status === "loading") return <CartSkeleton />;

  if (state.status === "error") {
    return (
      <Notice tone="danger" role="alert" title="Não foi possível atualizar a sacola">
        <p>{state.message}</p>
        <Button variant="secondary" size="sm" className="mt-3" onClick={() => void fetchQuote(items)}>
          Tentar de novo
        </Button>
      </Notice>
    );
  }

  const { quote } = state;
  // Vitrine de demonstração (config/demonstracao.ts): sacola só com o produto de demonstração segue para a compra de
  // demonstração (sem preço, sem cobrança, sem pedido no banco). Misturada com produto real, não finaliza.
  const demo = quote.demoCheckout;
  const mixedDemo = !demo && quote.lines.some((l) => l.demoCheckout);
  // A cotação só devolve itens com preço e disponíveis; os demais produtos de demonstração não viram pedido.
  const canCheckout = demo || (SITE_CHECKOUT_ENABLED && quote.lines.length > 0 && !quote.hasDemoItems);

  return (
    <div className="grid animate-surgir grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-6">
      <div className="min-w-0 space-y-4">
        {undoNotice}
        {quote.issues.length ? <Issues issues={quote.issues} /> : null}
        {demo ? (
          <Notice tone="demo" title="Compra de demonstração">
            Este produto serve para mostrar como a compra pelo site funciona: não tem preço, nada é cobrado e nenhum pedido
            é registrado.
          </Notice>
        ) : mixedDemo ? (
          <Notice tone="demo" title="Produto de demonstração na sacola">
            O produto de demonstração não pode ser comprado junto com os outros. Tire-o da sacola para finalizar.
          </Notice>
        ) : quote.hasDemoItems ? (
          <Notice tone="demo" title="Valores ilustrativos">
            A sacola contém produtos de demonstração. Os valores servem só para testar a loja.
          </Notice>
        ) : null}

        <ul className="divide-y divide-line overflow-hidden rounded-lg bg-white">
          {quote.lines.map((line) => (
            <li key={`${line.productId}:${line.variantId}`} className="flex gap-4 p-4 sm:p-5">
              <div className="relative aspect-square w-20 shrink-0 self-start overflow-hidden rounded-md bg-pale-blue sm:w-28">
                {line.imageUrl ? (
                  <Image
                    src={line.imageUrl}
                    alt={line.imageAlt}
                    fill
                    sizes="128px"
                    unoptimized={line.imageUrl.endsWith(".svg")}
                    className="object-cover"
                  />
                ) : null}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                  <div className="min-w-0">
                    <Link
                      href={`/produtos/${line.slug}`}
                      className="inline-flex min-h-11 items-center font-semibold text-deep-fjord hover:underline"
                    >
                      {line.name}
                    </Link>
                    {line.variantName ? <p className="text-sm text-muted">{line.variantName}</p> : null}
                    <p className="text-sm text-muted">
                      {line.unitPriceCents === null ? DEMO_PRICE_LABEL : `${formatPrice(line.unitPriceCents)} cada`}
                    </p>
                  </div>
                  {line.lineTotalCents === null ? null : <p className="font-bold text-air-blue-ink">{formatPrice(line.lineTotalCents)}</p>}
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <QuantityStepper
                    name={line.name}
                    quantity={line.quantity}
                    onChange={(q) => cart.setQuantity(line.productId, line.variantId, q)}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      removeLine({ productId: line.productId, variantId: line.variantId, quantity: line.quantity, name: line.name })
                    }
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-muted hover:bg-pale-blue hover:text-danger"
                  >
                    <TrashIcon className="h-4 w-4" /> Remover
                    <span className="sr-only"> {line.name}</span>
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <aside aria-labelledby="resumo-titulo" className="min-w-0 lg:sticky lg:top-24 lg:self-start">
        <div className="space-y-4 rounded-lg bg-white p-4 shadow-[var(--shadow-soft)] sm:p-5">
          <h2 id="resumo-titulo" className="text-lg font-bold">
            Resumo
          </h2>
          {demo ? null : (
            <dl className="space-y-2 text-[0.9375rem]">
              <div className="flex justify-between gap-4">
                <dt className="text-muted">Subtotal</dt>
                <dd className="font-semibold text-ink">{formatPrice(quote.subtotalCents)}</dd>
              </div>
            </dl>
          )}
          <div className={`space-y-2 ${demo ? "" : "border-t border-line pt-3"}`}>
            <h3 className="text-[0.9375rem] font-semibold text-ink">Calcular frete</h3>
            <ShippingEstimate items={quote.normalizedItems} demo={demo} />
          </div>
          {demo ? null : <p className="text-xs text-muted">Valores recalculados pela loja agora; o navegador não define preços.</p>}
          {canCheckout ? (
            <>
              <ButtonLink href="/finalizar" size="lg" className="w-full">
                Finalizar compra
              </ButtonLink>
              <p className="text-sm text-ink">
                Prefere falar com alguém? Chame o{" "}
                <Link href="/atendimento" className="link">
                  atendimento da {brand.name}
                </Link>
                {hasAnyContact() ? "." : " (canais em configuração)."}
              </p>
            </>
          ) : (
            <>
              <Button size="lg" className="w-full" disabled aria-describedby="checkout-indisponivel">
                Finalizar compra
              </Button>
              {mixedDemo ? (
                <p id="checkout-indisponivel" className="text-sm text-ink">
                  Para finalizar, tire da sacola o produto de demonstração.
                </p>
              ) : (
                <p id="checkout-indisponivel" className="text-sm text-ink">
                  A compra online ainda não está ativa. Para comprar, fale com o{" "}
                  <Link href="/atendimento" className="link">
                    atendimento da {brand.name}
                  </Link>
                  {hasAnyContact() ? "." : " (canais em configuração)."}
                </p>
              )}
            </>
          )}
        </div>
      </aside>

      {canCheckout ? (
        <>
          {/* Celular: subtotal e "Finalizar compra" sempre à mão; o espaçador evita que a barra cubra o fim da sacola. */}
          <div className="h-20 lg:hidden" aria-hidden="true" />
          <div
            data-barra-fixa
            className="fixed inset-x-0 bottom-0 z-30 flex h-[calc(4rem+env(safe-area-inset-bottom))] items-center gap-3 border-t border-line bg-white px-4 pb-[env(safe-area-inset-bottom)] shadow-[0_-6px_20px_rgb(19_41_64/0.08)] lg:hidden"
          >
            {demo ? null : (
              <div className="shrink-0">
                <p className="text-xs text-muted">Subtotal</p>
                <p className="text-lg font-bold text-ink">{formatPrice(quote.subtotalCents)}</p>
              </div>
            )}
            <ButtonLink href="/finalizar" size="lg" className="flex-1">
              Finalizar compra
            </ButtonLink>
          </div>
        </>
      ) : null}
    </div>
  );
}

function UndoNotice({ name, onUndo }: { name: string; onUndo: () => void }) {
  return (
    <Notice tone="info" role="status">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="min-w-0 break-words">{name} foi removido da sacola.</p>
        <Button variant="secondary" size="sm" onClick={onUndo}>
          Desfazer
        </Button>
      </div>
    </Notice>
  );
}

function Issues({ issues }: { issues: string[] }) {
  return (
    <Notice tone="warning" role="status" title="Sua sacola foi atualizada">
      <ul className="list-disc space-y-1 pl-5">
        {issues.map((i) => (
          <li key={i}>{i}</li>
        ))}
      </ul>
    </Notice>
  );
}

function QuantityStepper({ name, quantity, onChange }: { name: string; quantity: number; onChange: (q: number) => void }) {
  return (
    <div className="inline-flex items-center rounded-full border border-line" role="group" aria-label={`Quantidade de ${name}`}>
      <button
        type="button"
        onClick={() => onChange(quantity - 1)}
        disabled={quantity <= 1}
        className="inline-flex h-11 w-11 items-center justify-center rounded-full text-deep-fjord hover:bg-pale-blue disabled:opacity-40"
      >
        <MinusIcon className="h-4 w-4" />
        <span className="sr-only">Diminuir</span>
      </button>
      <span className="min-w-8 text-center font-semibold tabular-nums" aria-live="polite">
        {quantity}
      </span>
      <button
        type="button"
        onClick={() => onChange(quantity + 1)}
        disabled={quantity >= MAX_QUANTITY_PER_LINE}
        className="inline-flex h-11 w-11 items-center justify-center rounded-full text-deep-fjord hover:bg-pale-blue disabled:opacity-40"
      >
        <PlusIcon className="h-4 w-4" />
        <span className="sr-only">Aumentar</span>
      </button>
    </div>
  );
}

function CartSkeleton() {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-6" aria-busy="true" aria-label="Carregando sacola">
      <div className="space-y-3 rounded-[1.25rem] border border-line bg-white p-5">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
      <Skeleton className="h-64 w-full rounded-[1.25rem]" />
    </div>
  );
}
