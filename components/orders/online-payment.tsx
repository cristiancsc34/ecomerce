"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { checkPaymentAction, startPaymentAction } from "@/lib/orders/payment-actions";
import type { OnlineMethod } from "@/lib/payments/types";
import type { OpenCharge, PaymentResult, PaymentState, PixView } from "@/lib/payments/service";
import { Button, buttonClasses } from "@/components/ui/button";
import { AlertIcon, CheckIcon, ChevronLeftIcon, CopyIcon, ExternalIcon, ShieldIcon } from "@/components/ui/icons";

/**
 * Pagamento online na página do pedido, pensado para o celular:
 * - Escolha da forma (quando o provedor tem formas, como a Blu: Pix ou cartão).
 * - Pix: botão "Copiar código Pix" em destaque (quem está no celular não consegue ler o QR Code da própria tela),
 *   passo a passo e QR Code para quem paga com outro aparelho.
 * - Cartão: página segura da Blu em outra aba; esta página acompanha e avisa quando o pagamento for aprovado.
 * - Provedor de página única (Mercado Pago, simulado): "Pagar agora" leva à página do provedor, que devolve aqui.
 * A confirmação vem sempre do servidor (consulta ao provedor). O navegador só pergunta.
 */

type Props = {
  code: string;
  token: string;
  totalLabel: string;
  methods: OnlineMethod[] | null;
  maxInstallments: number | null;
  /** Link do WhatsApp da loja com a mensagem pronta (ou null). */
  helpHref: string | null;
};

type View =
  | { kind: "carregando" }
  /** `watch`: há cobrança aberta (o cliente pediu outra forma): a página continua conferindo se a anterior caiu. */
  | { kind: "escolher"; notice?: string; watch?: boolean }
  | { kind: "pix"; charge: OpenCharge; pix: PixView | null }
  | { kind: "pagina"; charge: OpenCharge }
  | { kind: "pago" }
  | { kind: "analise" }
  | { kind: "encerrado" };

/** Ref do Pix que está na tela (o servidor só reenvia o código quando o Pix aberto é outro). */
const pixShown = (view: View) => (view.kind === "pix" && view.pix ? view.charge.ref : null);

const CHECKING = "Conferindo com o banco…";

/** Intervalo entre consultas: rápido no começo (o Pix costuma cair em segundos), depois mais espaçado. */
function pollDelay(elapsedMs: number): number | null {
  if (elapsedMs < 3 * 60_000) return 4_000;
  if (elapsedMs < 15 * 60_000) return 10_000;
  if (elapsedMs < 45 * 60_000) return 30_000;
  return null;
}

const dateFormat = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" });

function validUntil(iso: string | null): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? null : dateFormat.format(new Date(ms));
}

function lastNotice(state: Extract<PaymentState, { state: "nenhuma" }>): string | undefined {
  if (!state.last) return undefined;
  if (state.last.status === "expirado") {
    return state.last.method === "pix" ? "O código Pix anterior venceu. Gere um novo abaixo." : "O link de pagamento anterior venceu. Escolha como quer pagar.";
  }
  return "O pagamento anterior não foi aprovado. Tente de novo ou escolha outra forma.";
}

function viewFromState(state: PaymentState, previous: View): View {
  switch (state.state) {
    case "pago":
      return { kind: "pago" };
    case "em_analise":
      return { kind: "analise" };
    case "encerrado":
    case "indisponivel":
      return { kind: "encerrado" };
    case "nenhuma":
      return { kind: "escolher", notice: lastNotice(state) };
    case "pendente": {
      const { charge } = state;
      if (charge.method === "pix" || charge.pix) {
        // As consultas seguintes não reenviam o QR Code do mesmo Pix: mantém o que a página já tem (só desse Pix).
        const pix = charge.pix ?? (previous.kind === "pix" && previous.charge.ref === charge.ref ? previous.pix : null);
        return { kind: "pix", charge, pix };
      }
      return { kind: "pagina", charge };
    }
  }
}

export function OnlinePayment({ code, token, totalLabel, methods, maxInstallments, helpHref }: Props) {
  const router = useRouter();
  const [view, setView] = useState<View>({ kind: "carregando" });
  const [busy, setBusy] = useState<OnlineMethod | "unica" | "conferir" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string>("");
  const [stopped, setStopped] = useState(false);
  const viewRef = useRef(view);
  useEffect(() => {
    viewRef.current = view;
  }, [view]);
  const pollStart = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlight = useRef(false);
  /** Muda a cada ação do cliente (escolher forma, pedir outra forma): resposta de consulta antiga é descartada. */
  const epoch = useRef(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  /** Pedido de foco no título: o efeito abaixo roda depois de a tela nova entrar na página (não antes). */
  const [focusTick, setFocusTick] = useState(0);
  useEffect(() => {
    if (focusTick > 0) headingRef.current?.focus();
  }, [focusTick]);

  const apply = useCallback(
    (result: PaymentResult, opts: { focus?: boolean } = {}) => {
      if (!result.ok) return false;
      const before = viewRef.current;
      const next = viewFromState(result.payment, before);
      viewRef.current = next;
      setView(next);
      if (next.kind === "pago" && before.kind !== "pago") {
        setStatus("Pagamento confirmado!");
        // A página inteira passa a mostrar "Pagamento confirmado" (etapas, avisos).
        setTimeout(() => router.refresh(), 2_500);
      }
      // O foco acompanha a troca de tela quando estava aqui (ex.: no botão "Já paguei", que some) ou em lugar nenhum.
      const active = document.activeElement;
      const focusWasHere = !active || active === document.body || Boolean(rootRef.current?.contains(active));
      if (opts.focus || (next.kind !== before.kind && before.kind !== "carregando" && focusWasHere)) {
        setFocusTick((n) => n + 1);
      }
      return true;
    },
    [router],
  );

  const check = useCallback(
    async (opts: { manual?: boolean } = {}) => {
      // A consulta manual ("Já paguei") não espera a automática terminar.
      if (inFlight.current && !opts.manual) return;
      if (!opts.manual) inFlight.current = true;
      const myEpoch = epoch.current;
      try {
        const result = await checkPaymentAction(code, token, pixShown(viewRef.current));
        if (myEpoch !== epoch.current) return;
        if (!result.ok) {
          if (opts.manual) setError(result.error);
          return;
        }
        // Na escolha de outra forma, a tela só muda sozinha se o pagamento caiu (ou foi para conferência).
        if (viewRef.current.kind === "escolher" && (result.payment.state === "pendente" || result.payment.state === "nenhuma")) return;
        apply(result);
        if (opts.manual && result.payment.state === "pendente") {
          setStatus("Ainda não recebemos a confirmação do banco. Pode levar alguns segundos: esta página atualiza sozinha.");
        }
      } catch {
        if (opts.manual && myEpoch === epoch.current) setError("Sem conexão agora. Confira a internet e tente de novo.");
      } finally {
        if (!opts.manual) inFlight.current = false;
        if (opts.manual) setStatus((current) => (current === CHECKING ? "" : current));
      }
    },
    [apply, code, token],
  );

  // Ao abrir: retoma o pagamento em andamento (o cliente que volta encontra o mesmo Pix).
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const result = await checkPaymentAction(code, token, null);
        if (!alive) return;
        pollStart.current = Date.now();
        if (apply(result)) return;
        if (!result.ok) setError(result.error);
      } catch {
        if (!alive) return;
        setError("Sem conexão agora. Confira a internet e tente de novo.");
      }
      // Sem conseguir conferir: o cliente escolhe a forma (o servidor confere de novo as abertas antes de cobrar).
      setView({ kind: "escolher" });
    })();
    return () => {
      alive = false;
    };
  }, [apply, code, token]);

  const waiting = view.kind === "pix" || view.kind === "pagina" || (view.kind === "escolher" && Boolean(view.watch));

  // Enquanto espera: consulta de tempos em tempos (para quando a aba some e volta a consultar ao reaparecer).
  useEffect(() => {
    if (!waiting) return;
    let cancelled = false;
    // Cada volta à aba começa uma rodada nova; a rodada antiga para (sem consultas em dobro).
    let round = 0;
    const schedule = (r: number) => {
      if (cancelled || r !== round) return;
      const delay = pollDelay(Date.now() - pollStart.current);
      if (delay === null) {
        setStopped(true);
        return;
      }
      timer.current = setTimeout(async () => {
        if (document.visibilityState === "visible") await check();
        schedule(r);
      }, delay);
    };
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      // Voltou do app do banco ou da página da Blu: confere na hora e retoma o ritmo rápido.
      pollStart.current = Date.now();
      setStopped(false);
      if (timer.current) clearTimeout(timer.current);
      round += 1;
      const r = round;
      void check().then(() => schedule(r));
    };
    // Parada (passou do tempo): volta com "Já paguei", com outra forma ou com a volta à aba.
    if (!stopped) schedule(round);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      if (timer.current) clearTimeout(timer.current);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [waiting, stopped, check]);

  async function start(method: OnlineMethod | null) {
    epoch.current += 1;
    setBusy(method ?? "unica");
    setError(null);
    setStatus("");
    setStopped(false);
    let leaving = false;
    try {
      const result = await startPaymentAction(code, token, method);
      if (!result.ok) return setError(result.error);
      const payment = result.payment;
      if (payment.state === "pendente" && payment.charge.sameTab && payment.charge.checkoutUrl) {
        // Mercado Pago e simulado: a página do provedor devolve o cliente para cá.
        leaving = true;
        window.location.assign(payment.charge.checkoutUrl);
        return;
      }
      pollStart.current = Date.now();
      apply(result, { focus: true });
    } catch {
      setError("Sem conexão agora. Confira a internet e tente de novo.");
    } finally {
      // Indo para a página do provedor: o botão continua em "Abrindo…" (sem segundo clique).
      if (!leaving) setBusy(null);
    }
  }

  async function confirmNow() {
    setBusy("conferir");
    setError(null);
    setStatus(CHECKING);
    pollStart.current = Date.now();
    setStopped(false);
    await check({ manual: true });
    setBusy(null);
  }

  function changeMethod() {
    epoch.current += 1;
    setError(null);
    setStatus("");
    setStopped(false);
    pollStart.current = Date.now();
    const next: View = { kind: "escolher", notice: "Já pagou? Não pague de novo: a confirmação pode levar alguns minutos e esta página avisa.", watch: true };
    viewRef.current = next;
    setView(next);
    setFocusTick((n) => n + 1);
  }

  const help = helpHref ? (
    <a href={helpHref} target="_blank" rel="noopener noreferrer" className="font-semibold text-air-blue-ink underline underline-offset-2">
      fale com a loja pelo WhatsApp
    </a>
  ) : (
    <a href="/atendimento" className="font-semibold text-air-blue-ink underline underline-offset-2">
      fale com o atendimento
    </a>
  );

  const errorBox = error ? (
    <p role="alert" className="flex items-start gap-2 text-sm font-medium text-danger">
      <AlertIcon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{error}</span>
    </p>
  ) : null;

  // Uma região de avisos só, que existe desde o começo: o leitor de tela anuncia o que muda (inclusive "Pagamento
  // confirmado!" quando a tela inteira troca).
  const frame = (children: ReactNode) => (
    <div ref={rootRef}>
      {children}
      <p role="status" aria-live="polite" className={view.kind === "pago" || !status ? "sr-only" : "mt-3 text-sm text-ink"}>
        {status}
      </p>
    </div>
  );

  if (view.kind === "encerrado") return null;

  if (view.kind === "carregando") {
    return frame(
      <div className="space-y-3" data-testid="pagamento" aria-busy="true">
        <p className="text-sm text-muted">Carregando o pagamento…</p>
        <div className="h-12 w-full animate-pulse rounded-full bg-sky-mist/70 sm:w-72" />
      </div>,
    );
  }

  if (view.kind === "pago") {
    return frame(
      <div className="flex items-start gap-3" data-testid="pagamento" data-estado="pago">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-success text-white" aria-hidden="true">
          <CheckIcon className="h-5 w-5" />
        </span>
        <div>
          <h2 ref={headingRef} tabIndex={-1} className="text-xl font-bold text-deep-fjord outline-none">
            Pagamento confirmado!
          </h2>
          <p className="mt-1 text-ink">Recebemos o seu pagamento de {totalLabel}. Agora é com a gente: preparamos o seu pedido.</p>
        </div>
      </div>,
    );
  }

  if (view.kind === "analise") {
    return frame(
      <div className="space-y-2" data-testid="pagamento" data-estado="analise">
        <h2 ref={headingRef} tabIndex={-1} className="text-lg font-bold text-deep-fjord outline-none">
          Pagamento em conferência
        </h2>
        <p className="text-ink">
          O banco avisou um pagamento que a loja precisa conferir antes de confirmar o pedido. Não pague de novo: a loja fala
          com você. Se preferir, {help}.
        </p>
      </div>,
    );
  }

  if (view.kind === "escolher") {
    if (!methods) {
      return frame(
        <div className="space-y-2" data-testid="pagar-agora">
          <Button size="lg" onClick={() => start(null)} loading={busy === "unica"} loadingLabel="Abrindo o pagamento…" className="w-full sm:w-auto">
            Pagar agora ({totalLabel})
          </Button>
          <p className="text-sm text-muted">Na página segura de pagamento. O pedido é confirmado assim que o pagamento cair.</p>
          {errorBox}
        </div>,
      );
    }
    return frame(
      <div className="space-y-3" data-testid="pagamento" data-estado="escolher">
        <h2 ref={headingRef} tabIndex={-1} className="text-lg font-bold text-deep-fjord outline-none">
          Como você prefere pagar {totalLabel}?
        </h2>
        {view.notice ? (
          <p className="flex items-start gap-2 rounded-xl border border-sky-mist bg-white p-3 text-sm text-ink">
            <AlertIcon className="mt-0.5 h-4 w-4 shrink-0 text-air-blue-ink" aria-hidden="true" />
            <span>{view.notice}</span>
          </p>
        ) : null}
        <div className="grid gap-3 sm:grid-cols-2">
          {methods.includes("pix") ? (
            <MethodOption
              title="Pix"
              detail="Copia e cola ou QR Code, aqui mesmo. O pedido é confirmado assim que o Pix cair."
              busy={busy === "pix"}
              disabled={busy !== null}
              onClick={() => start("pix")}
              testId="forma-pix"
            />
          ) : null}
          {methods.includes("cartao") ? (
            <MethodOption
              title="Cartão de crédito"
              detail={`${maxInstallments && maxInstallments > 1 ? `Em até ${maxInstallments}x, n` : "N"}a página segura do banco Blu.`}
              busy={busy === "cartao"}
              disabled={busy !== null}
              onClick={() => start("cartao")}
              testId="forma-cartao"
            />
          ) : null}
        </div>
        {errorBox}
        <p className="flex items-start gap-2 text-sm text-muted">
          <ShieldIcon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Pagamento processado pelo banco Blu. Os dados do cartão são digitados só na página do banco. Prefere boleto ou outra
            forma? {help}.
          </span>
        </p>
      </div>,
    );
  }

  if (view.kind === "pix") {
    const until = validUntil(view.pix?.expiresAt ?? view.charge.expiresAt);
    return frame(
      <div className="space-y-4" data-testid="pagamento" data-estado="pix">
        <div>
          <h2 ref={headingRef} tabIndex={-1} className="text-lg font-bold text-deep-fjord outline-none">
            Pague {totalLabel} com Pix
          </h2>
          {until ? <p className="text-sm text-muted">Código válido até {until}.</p> : null}
        </div>

        {view.pix ? (
          <div className="grid gap-5 sm:grid-cols-[12rem_minmax(0,1fr)] sm:items-start">
            <div className="order-2 sm:order-1">
              {view.pix.qrCodeSrc ? (
                <figure className="mx-auto w-48 rounded-xl border border-line bg-white p-2 sm:mx-0">
                  {/* eslint-disable-next-line @next/next/no-img-element -- QR Code gerado no servidor (data:) */}
                  <img src={view.pix.qrCodeSrc} alt={`QR Code do Pix de ${totalLabel}`} width={176} height={176} className="h-44 w-44" data-testid="pix-qrcode" />
                  <figcaption className="mt-1 text-center text-xs text-muted">Pagando com outro aparelho? Leia o QR Code.</figcaption>
                </figure>
              ) : null}
            </div>
            <div className="order-1 space-y-3 sm:order-2">
              <PixCopy copyPaste={view.pix.copyPaste} />
              <ol className="space-y-1.5 text-sm text-ink">
                <li>
                  <strong>1.</strong> Toque em “Copiar código Pix”.
                </li>
                <li>
                  <strong>2.</strong> No app do seu banco, escolha <strong>Pix copia e cola</strong>.
                </li>
                <li>
                  <strong>3.</strong> Cole o código, confira o valor de {totalLabel} e confirme.
                </li>
              </ol>
            </div>
          </div>
        ) : (
          <p className="text-sm text-ink">{view.charge.unverified ? "Não conseguimos falar com o banco agora. Tentando de novo…" : "Carregando o código Pix…"}</p>
        )}

        <WaitingBox stopped={stopped} unverified={view.charge.unverified} />
        {errorBox}
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <Button variant="secondary" onClick={confirmNow} loading={busy === "conferir"} loadingLabel="Conferindo…">
            Já paguei
          </Button>
          {methods && methods.length > 1 ? (
            <Button variant="ghost" onClick={changeMethod} disabled={busy !== null}>
              <ChevronLeftIcon className="h-4 w-4" aria-hidden="true" /> Pagar de outra forma
            </Button>
          ) : null}
        </div>
      </div>,
    );
  }

  // Página do provedor em outra aba (cartão na Blu) ou cobrança de página única que o cliente já abriu.
  const url = view.charge.checkoutUrl;
  const sameTab = view.charge.sameTab;
  return frame(
    <div className="space-y-4" data-testid="pagamento" data-estado="pagina">
      <div>
        <h2 ref={headingRef} tabIndex={-1} className="text-lg font-bold text-deep-fjord outline-none">
          {view.charge.method === "cartao" ? `Pague ${totalLabel} com cartão` : `Continue o pagamento de ${totalLabel}`}
        </h2>
        <p className="mt-1 text-sm text-ink">
          {sameTab
            ? "Você já começou o pagamento. Continue na página segura de pagamento."
            : `O pagamento é feito na página segura do banco Blu${maxInstallments && maxInstallments > 1 ? `, em até ${maxInstallments}x` : ""}. Os dados do cartão não passam pela loja.`}
        </p>
      </div>
      {url ? (
        sameTab ? (
          <a href={url} className={buttonClasses({ size: "lg", className: "w-full sm:w-auto" })}>
            Continuar pagamento
          </a>
        ) : (
          <a href={url} target="_blank" rel="noopener noreferrer" className={buttonClasses({ size: "lg", className: "w-full sm:w-auto" })} data-testid="abrir-pagina-pagamento">
            Abrir página de pagamento <ExternalIcon className="h-5 w-5" aria-hidden="true" />
            <span className="sr-only"> (abre em outra aba)</span>
          </a>
        )
      ) : null}
      {sameTab ? null : (
        <WaitingBox stopped={stopped} unverified={view.charge.unverified} text="Depois de pagar, volte para esta aba: ela atualiza sozinha quando o banco aprovar." />
      )}
      {errorBox}
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {sameTab ? null : (
          <Button variant="secondary" onClick={confirmNow} loading={busy === "conferir"} loadingLabel="Conferindo…">
            Já paguei
          </Button>
        )}
        {methods && methods.length > 1 ? (
          <Button variant="ghost" onClick={changeMethod} disabled={busy !== null}>
            <ChevronLeftIcon className="h-4 w-4" aria-hidden="true" /> Pagar de outra forma
          </Button>
        ) : null}
      </div>
    </div>,
  );
}

function MethodOption({ title, detail, busy, disabled, onClick, testId }: { title: string; detail: string; busy: boolean; disabled: boolean; onClick: () => void; testId: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-busy={busy || undefined}
      data-testid={testId}
      className="flex min-h-20 w-full flex-col items-start justify-center gap-1 rounded-2xl border-2 border-deep-fjord/20 bg-white p-4 text-left transition-colors hover:border-deep-fjord focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-air-blue disabled:cursor-not-allowed disabled:opacity-60"
    >
      <span className="text-base font-bold text-deep-fjord">{busy ? `Preparando ${title === "Pix" ? "o Pix" : "o pagamento"}…` : title}</span>
      <span className="text-sm text-ink">{detail}</span>
    </button>
  );
}

function PixCopy({ copyPaste }: { copyPaste: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const fieldRef = useRef<HTMLTextAreaElement>(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(copyPaste);
      setState("copied");
      setTimeout(() => setState("idle"), 4_000);
    } catch {
      // Sem permissão para a área de transferência: seleciona o código para o cliente copiar.
      setState("failed");
      fieldRef.current?.focus();
      fieldRef.current?.select();
    }
  }

  return (
    <div className="space-y-2">
      <Button size="lg" onClick={copy} className="w-full sm:w-auto" data-testid="copiar-pix">
        {state === "copied" ? <CheckIcon className="h-5 w-5" aria-hidden="true" /> : <CopyIcon className="h-5 w-5" aria-hidden="true" />}
        {state === "copied" ? "Código copiado!" : "Copiar código Pix"}
      </Button>
      <label className="block">
        <span className="sr-only">Código Pix copia e cola</span>
        <textarea
          ref={fieldRef}
          readOnly
          value={copyPaste}
          rows={3}
          onFocus={(e) => e.currentTarget.select()}
          className="block w-full resize-none rounded-xl border border-line bg-cloud p-3 font-mono text-xs break-all text-ink"
          data-testid="pix-copia-e-cola"
        />
      </label>
      <p role="status" className="text-xs text-muted">
        {state === "failed" ? "Não deu para copiar sozinho. O código está selecionado: use Copiar do seu celular." : state === "copied" ? "Agora cole no app do seu banco." : ""}
      </p>
    </div>
  );
}

function WaitingBox({ stopped, unverified, text }: { stopped: boolean; unverified?: boolean; text?: string }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-sky-mist bg-white p-3">
      <span className="relative mt-1.5 flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
        {stopped ? null : <span className="absolute inline-flex h-full w-full rounded-full bg-air-blue opacity-60 motion-safe:animate-ping" />}
        <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-air-blue" />
      </span>
      <p className="text-sm text-ink">
        {stopped
          ? "Ainda aguardando o pagamento. Já pagou? Toque em “Já paguei” para conferir."
          : unverified
            ? "Não conseguimos falar com o banco agora. Tentando de novo…"
            : (text ?? "Aguardando o pagamento. Esta página atualiza sozinha assim que o banco confirmar.")}
      </p>
    </div>
  );
}
