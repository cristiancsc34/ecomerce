"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useState, useSyncExternalStore } from "react";
import { cart } from "@/lib/cart/store";
import { formatPrice } from "@/lib/catalog/money";
import { availability, fromPriceCents, hasPriceRange, sortedVariants } from "@/lib/catalog/product-helpers";
import { SIZE_INFO, type Product, type ProductVariant } from "@/lib/catalog/types";
import { Button, buttonClasses } from "@/components/ui/button";
import { BagIcon, CheckIcon, CubeIcon } from "@/components/ui/icons";
import { NO_PRICE_LABEL, SHOWCASE_MESSAGE, SHOWCASE_SHORT_LABEL } from "./price";
import { useVariantSelection } from "./variant-selection";

type PanelProduct = Pick<
  Product,
  "id" | "name" | "priceCents" | "compareAtPriceCents" | "stockQuantity" | "variants" | "isDemo" | "showcaseOnly"
>;

type PanelProps = { product: PanelProduct; has3d?: boolean };

/** Evento que abre o assistente (ouvido por `assistant-widget.tsx`). */
const OPEN_ASSISTANT_EVENT = "az:abrir-assistente";
/** Evento que o widget dispara ao montar (marca `data-assistente` no <html>). */
const ASSISTANT_READY_EVENT = "az:assistente-pronto";

function subscribeAssistant(onChange: () => void) {
  window.addEventListener(ASSISTANT_READY_EVENT, onChange);
  return () => window.removeEventListener(ASSISTANT_READY_EVENT, onChange);
}

/** O assistente só existe com a chave no servidor: sem o widget na página, nada de botão que não faz nada. */
function useAssistantAvailable(): boolean {
  return useSyncExternalStore(
    subscribeAssistant,
    () => document.documentElement.dataset.assistente === "on",
    () => false,
  );
}

function openAssistant() {
  window.dispatchEvent(new CustomEvent(OPEN_ASSISTANT_EVENT));
}

/** Lê ?tamanho= da URL para pré-selecionar (vindo de um link com o tamanho). */
export function PurchasePanelWithParams(props: PanelProps) {
  const params = useSearchParams();
  const size = params.get("tamanho");
  const preselected = props.product.variants.find((v) => v.size === size)?.id ?? null;
  return <PurchasePanel {...props} initialVariantId={preselected} />;
}

/**
 * Preço, tamanhos e compra. No celular os botões ficam numa barra fixa no
 * rodapé (sempre à mão); no computador, logo abaixo do preço.
 */
export function PurchasePanel({
  product,
  has3d = false,
  initialVariantId = null,
}: PanelProps & { initialVariantId?: string | null }) {
  const router = useRouter();
  const variants = sortedVariants(product);
  const needsVariant = variants.length > 0;
  // Variações de cor ou tecido viram o seletor "Cor" (com amostras); as demais, "Tamanho".
  const byColor = needsVariant && variants.every((v) => v.colorHex);
  const shared = useVariantSelection();
  const [localId, setLocalId] = useState<string | null>(
    initialVariantId ?? (variants.length === 1 ? variants[0].id : null),
  );
  const variantId = shared ? shared.variantId : localId;
  const setVariantId = shared ? shared.setVariantId : setLocalId;
  const [feedback, setFeedback] = useState<"added" | "full" | null>(null);
  // Celular: o aviso fica uns segundos acima da barra fixa (quem rolou até a descrição também vê).
  const [floating, setFloating] = useState(false);
  const [feedbackKey, setFeedbackKey] = useState(0);
  const groupId = useId();
  const assistant = useAssistantAvailable();

  // Tamanho vindo do link (?tamanho=): entra na seleção compartilhada.
  useEffect(() => {
    if (shared && initialVariantId && !shared.variantId) shared.setVariantId(initialVariantId);
    // Só na chegada.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!floating) return;
    const t = setTimeout(() => setFloating(false), 4000);
    return () => clearTimeout(t);
  }, [floating, feedbackKey]);

  const variant: ProductVariant | null = variants.find((v) => v.id === variantId) ?? null;
  const price = variant ? variant.priceCents : needsVariant ? null : product.priceCents;
  const status = availability(product, variant);
  const outOfStock = status === "out_of_stock";
  // Sem preço: o produto (sem variações) ou a variação escolhida.
  const showcase = Boolean(product.showcaseOnly);
  const noPrice = needsVariant ? variant !== null && variant.priceCents === null : product.priceCents === null;
  const mustChooseSize = needsVariant && !variant;
  // Vitrine de demonstração (issue #29): nunca entra na sacola.
  const canAdd = !showcase && !noPrice && !outOfStock && !mustChooseSize;

  function add(): boolean {
    if (!canAdd) return false;
    const ok = cart.add(product.id, variant?.id ?? null, 1);
    setFeedback(ok ? "added" : "full");
    setFloating(true);
    setFeedbackKey((k) => k + 1);
    return ok;
  }

  function buyNow() {
    if (add()) router.push("/carrinho");
  }

  function chooseSize() {
    const el = document.getElementById(`${groupId}-sizes`);
    el?.scrollIntoView({ block: "center" });
    el?.querySelector<HTMLInputElement>("input")?.focus({ preventScroll: true });
  }

  const blockedLabel = showcase ? SHOWCASE_SHORT_LABEL : noPrice ? NO_PRICE_LABEL : outOfStock ? "Indisponível no momento" : null;
  // Sem preço: a saída útil é tirar dúvidas com o assistente (só se ele estiver ligado).
  const askAssistant = (showcase || noPrice) && assistant;

  const priceText = showcase
    ? null
    : price !== null
      ? formatPrice(price)
      : variant === null && fromPriceCents(product) !== null
        ? `${hasPriceRange(product) ? "a partir de " : ""}${formatPrice(fromPriceCents(product)!)}`
        : null;

  const showCompare =
    !showcase && !needsVariant && product.compareAtPriceCents !== null && product.priceCents !== null && product.compareAtPriceCents > product.priceCents;

  const barButton = "h-full flex-1 rounded-none! px-2! text-sm!";

  /** Botões de compra: no rodapé fixo (celular) ou abaixo do preço (computador). */
  function actions(place: "bar" | "inline") {
    const bar = place === "bar";
    if (mustChooseSize) {
      return (
        <Button size="lg" onClick={chooseSize} className={bar ? barButton : "flex-1"}>
          {byColor ? "Escolha uma cor" : "Escolha um tamanho"}
        </Button>
      );
    }
    // Celular: uma ação só na barra; "Adicionar à sacola" fica no bloco do computador.
    if (bar) {
      return (
        <Button size="lg" onClick={buyNow} className="h-full flex-1 rounded-none! text-base!">
          Comprar agora
        </Button>
      );
    }
    return (
      <>
        <Button size="lg" onClick={buyNow} className="w-full min-h-12">
          Comprar agora
        </Button>
        <Button
          variant="secondary"
          size="lg"
          onClick={add}
          aria-describedby={`${groupId}-feedback`}
          className="w-full"
        >
          <BagIcon className="h-5 w-5 shrink-0" /> Adicionar à sacola
        </Button>
      </>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-lg bg-cloud px-4 py-3">
        <p className="text-3xl font-bold text-air-blue-ink" aria-live="polite" data-testid="preco-atual">
          {priceText ?? (
            <span className="text-xl font-semibold text-ink" data-testid={showcase ? "aviso-demonstracao" : undefined}>
              {showcase ? SHOWCASE_MESSAGE : NO_PRICE_LABEL}
            </span>
          )}
          {showCompare ? (
            <span className="ml-2 text-base font-medium text-muted line-through">
              <span className="sr-only">Preço anterior: </span>
              {formatPrice(product.compareAtPriceCents!)}
            </span>
          ) : null}
        </p>
        {priceText === null && !showcase ? <p className="mt-1 text-sm text-muted">Este produto ainda não está à venda pelo site.</p> : null}
        {!showcase && status === "in_stock" ? <p className="mt-1 text-sm font-medium text-success">Disponível</p> : null}
        {!showcase && outOfStock ? <p className="mt-1 text-sm font-medium text-danger">Indisponível no momento</p> : null}
      </div>

      {byColor ? (
        <fieldset id={`${groupId}-sizes`} className="scroll-mt-28" data-testid="seletor-cor">
          <legend className="mb-2 font-semibold text-deep-fjord">
            Cor{variant ? <span className="font-normal text-ink">: {variant.name}</span> : null}
          </legend>
          <div className="flex flex-wrap gap-2">
            {variants.map((v) => {
              const vStatus = availability(product, v);
              const selected = v.id === variantId;
              return (
                <label
                  key={v.id}
                  title={v.name}
                  className={`relative flex h-12 w-12 cursor-pointer items-center justify-center rounded-full border-2 transition-colors has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-air-blue ${
                    selected ? "border-air-blue-ink" : "border-line hover:border-[#b9c9d6]"
                  } ${vStatus === "out_of_stock" ? "opacity-50" : ""}`}
                >
                  <input
                    type="radio"
                    name={`${groupId}-variant`}
                    value={v.id}
                    checked={selected}
                    onChange={() => {
                      setVariantId(v.id);
                      setFeedback(null);
                    }}
                    className="sr-only"
                  />
                  <span aria-hidden="true" className="h-9 w-9 rounded-full ring-1 ring-ink/15" style={{ backgroundColor: v.colorHex! }} />
                  <span className="sr-only">
                    {v.name}
                    {v.priceCents !== null ? `, ${formatPrice(v.priceCents)}` : ""}
                    {vStatus === "out_of_stock" ? ", indisponível" : ""}
                  </span>
                  {selected ? (
                    <CheckIcon aria-hidden="true" className="absolute -right-1 -top-1 h-5 w-5 rounded-full bg-air-blue-ink p-0.5 text-white" />
                  ) : null}
                </label>
              );
            })}
          </div>
          {variants.some((v) => v.example) ? (
            <p className="mt-2 text-xs text-muted">Cores de exemplo, só no ambiente de desenvolvimento (imagens ilustrativas).</p>
          ) : null}
        </fieldset>
      ) : needsVariant ? (
        <fieldset id={`${groupId}-sizes`} className="scroll-mt-28">
          <legend className="mb-2 font-semibold text-deep-fjord">Tamanho</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {variants.map((v) => {
              const vStatus = availability(product, v);
              const selected = v.id === variantId;
              return (
                <label
                  key={v.id}
                  className={`relative flex min-h-14 cursor-pointer items-center justify-between gap-3 rounded-lg border-2 px-4 py-2 transition-colors has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-air-blue ${
                    selected ? "border-air-blue-ink bg-pale-blue" : "border-line bg-white hover:border-[#b9c9d6]"
                  } ${vStatus === "out_of_stock" ? "opacity-60" : ""}`}
                >
                  <input
                    type="radio"
                    name={`${groupId}-variant`}
                    value={v.id}
                    checked={selected}
                    onChange={() => {
                      setVariantId(v.id);
                      setFeedback(null);
                    }}
                    className="sr-only"
                  />
                  <span className="min-w-0 text-[0.9375rem] font-medium leading-snug text-ink">
                    {v.size ? SIZE_INFO[v.size].label : v.name}
                    {v.widthCm && v.lengthCm ? (
                      <span className="block text-sm font-normal text-muted">
                        {v.widthCm} × {v.lengthCm} cm
                      </span>
                    ) : null}
                    {vStatus === "out_of_stock" ? <span className="block text-xs text-muted">Indisponível</span> : null}
                  </span>
                  <span className="flex items-center gap-2 text-[0.9375rem] font-semibold text-deep-fjord">
                    {v.priceCents === null ? (showcase ? null : NO_PRICE_LABEL) : formatPrice(v.priceCents)}
                    {selected ? <CheckIcon className="h-5 w-5" /> : null}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
      ) : null}

      <div className="hidden lg:grid lg:gap-2">
        {blockedLabel ? null : actions("inline")}
        {askAssistant ? (
          <Button variant="secondary" size="lg" onClick={openAssistant} className="w-full">
            Tirar dúvidas com o assistente
          </Button>
        ) : null}
        {has3d ? (
          <a
            href="#visualizador-3d"
            className={buttonClasses({ variant: blockedLabel ? "primary" : "ghost", size: "lg", className: "whitespace-nowrap" })}
          >
            <CubeIcon className="h-5 w-5" /> Ver em 3D
          </a>
        ) : null}
      </div>

      {/* Espaço reservado: a mensagem não empurra o conteúdo ao aparecer. */}
      <div id={`${groupId}-feedback`} role="status" className="min-h-11 text-sm">
        {feedback === "added" ? (
          <p
            key={feedbackKey}
            data-aviso-sacola
            className={`flex flex-wrap items-center gap-2 font-medium text-success ${floating ? floatingClasses : ""}`}
          >
            <CheckIcon className="h-5 w-5" /> Adicionado à sacola.
            <Link href="/carrinho" className="link inline-flex min-h-11 items-center">
              Ver sacola
            </Link>
          </p>
        ) : feedback === "full" ? (
          <p key={feedbackKey} className={`font-medium text-danger ${floating ? floatingClasses : ""}`}>Sua sacola atingiu o limite de itens diferentes.</p>
        ) : null}
      </div>

      {/* Barra fixa no celular: compra; sem preço, tirar dúvidas (com assistente) e o 3D, se houver. */}
      {blockedLabel && !has3d && !askAssistant ? null : (
        <div
          data-barra-fixa
          className="fixed inset-x-0 bottom-0 z-30 flex h-[calc(3.5rem+env(safe-area-inset-bottom))] border-t border-line bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-6px_20px_rgb(19_41_64/0.08)] lg:hidden"
        >
          {blockedLabel ? (
            <>
              {askAssistant ? (
                <Button variant="secondary" size="lg" onClick={openAssistant} className={barButton}>
                  Tirar dúvidas<span className="sr-only"> com o assistente</span>
                </Button>
              ) : (
                <p className="flex flex-1 items-center justify-center px-2 text-sm font-semibold text-muted">{blockedLabel}</p>
              )}
              {has3d ? (
                <a href="#visualizador-3d" className={buttonClasses({ size: "lg", className: barButton })}>
                  <CubeIcon className="h-5 w-5" /> Girar em 3D
                </a>
              ) : null}
            </>
          ) : (
            <>
              {has3d ? (
                <a
                  href="#visualizador-3d"
                  className="flex w-16 shrink-0 flex-col items-center justify-center gap-0.5 text-xs font-semibold text-deep-fjord"
                >
                  <CubeIcon className="h-5 w-5" /> 3D
                </a>
              ) : null}
              {actions("bar")}
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** Aviso flutuante só no celular (no computador ele já aparece ao lado dos botões). */
const floatingClasses =
  "max-lg:fixed max-lg:inset-x-3 max-lg:bottom-[calc(4.25rem+env(safe-area-inset-bottom))] max-lg:z-30 max-lg:rounded-lg max-lg:border max-lg:border-line max-lg:bg-white max-lg:px-4 max-lg:py-2 max-lg:shadow-[var(--shadow-lift)] max-lg:animate-aparecer";
