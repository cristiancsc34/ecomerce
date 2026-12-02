import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { publishIssues } from "@/lib/validation/product";
import type { Product } from "@/lib/catalog/types";
import { makeProduct } from "./factories";

/**
 * Publicar e tirar da loja pela lista de produtos (issue #16): só administrador, mesma regra do editor
 * (`publishIssues`), confirmação na tela e nenhum dado preenchido sozinho.
 */

const state = vi.hoisted(() => ({ role: "admin" as "admin" | "editor" | null, product: null as unknown, updates: [] as unknown[], list: [] as unknown[] }));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ updateTag: vi.fn(), cacheLife: vi.fn(), cacheTag: vi.fn() }));
vi.mock("@/lib/auth/staff", () => {
  class AuthorizationError extends Error {}
  return {
    AuthorizationError,
    requireStaffAction: async (minRole = "editor") => {
      if (!state.role) throw new AuthorizationError("Sua sessão expirou. Entre novamente.");
      if (minRole === "admin" && state.role !== "admin") throw new AuthorizationError("Somente administradores podem fazer isso.");
      return { userId: "u1", email: null, role: state.role, areas: [] };
    },
    requireStaffPage: async () => ({ userId: "u1", email: null, role: state.role, areas: [] }),
  };
});
vi.mock("@/lib/admin/data", () => ({ getAdminProduct: async () => state.product, listAdminProducts: async () => state.list }));
vi.mock("@/lib/supabase/server", () => ({
  createSessionClient: async () => ({
    from: () => ({
      update: (values: unknown) => ({
        eq: async () => {
          state.updates.push(values);
          return { error: null };
        },
      }),
    }),
  }),
}));

const { changeStatusAction } = await import("@/lib/admin/actions/products");
const { ListPublishButton } = await import("@/components/admin/list-publish-button");
const { default: AdminProductsPage } = await import("@/app/admin/(painel)/produtos/page");

const ID = "00000000-0000-4000-8000-000000000101";
const completo = (partial: Partial<Product> = {}) => makeProduct({ id: ID, status: "draft", ...partial });

beforeEach(() => {
  state.role = "admin";
  state.product = null;
  state.updates = [];
});

describe("ação do servidor", () => {
  it("admin publica produto completo e tira da loja", async () => {
    state.product = completo();
    expect(await changeStatusAction(ID, "published")).toEqual({ ok: true, data: {} });
    state.product = completo({ status: "published" });
    expect(await changeStatusAction(ID, "draft")).toEqual({ ok: true, data: {} });
    // Só o status muda: nada de preço, estoque ou descrição.
    expect(state.updates).toEqual([{ status: "published" }, { status: "draft" }]);
  });

  it("produto incompleto não publica e devolve o que falta", async () => {
    state.product = completo({ description: null, variants: [], priceCents: null, media: [] });
    const r = await changeStatusAction(ID, "published");
    expect(r.ok).toBe(false);
    const faltas = Object.values(r.ok ? {} : (r.fieldErrors ?? {})).join(" ");
    expect(faltas).toMatch(/descrição/);
    expect(faltas).toMatch(/preço/);
    expect(faltas).toMatch(/foto/);
    expect(state.updates).toEqual([]);
  });

  it("editor não publica nem tira da loja", async () => {
    state.role = "editor";
    state.product = completo();
    expect((await changeStatusAction(ID, "published")).ok).toBe(false);
    state.product = completo({ status: "published" });
    const r = await changeStatusAction(ID, "draft");
    expect(r).toEqual({ ok: false, error: "Somente administradores podem fazer isso." });
    expect(state.updates).toEqual([]);
  });

  it("editor continua mexendo em rascunho e revisão", async () => {
    state.role = "editor";
    state.product = completo();
    expect((await changeStatusAction(ID, "review")).ok).toBe(true);
    expect(state.updates).toEqual([{ status: "review" }]);
  });
});

const router = { push() {}, replace() {}, back() {}, forward() {}, refresh() {}, prefetch() {} };
function render(product: Product) {
  const issues = product.status === "published" ? [] : publishIssues(product).map((i) => i.message);
  return renderToStaticMarkup(
    createElement(
      AppRouterContext.Provider,
      { value: router as never },
      createElement(ListPublishButton, { productId: product.id, productName: product.name, status: product.status, issues }),
    ),
  );
}
const buttons = (html: string) =>
  [...html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].map((m) => ({ label: m[2].replace(/<[^>]+>/g, "").trim(), disabled: /\sdisabled(=|\s|$)/.test(m[1]) }));

describe("botão da lista", () => {
  it("rascunho completo: Publicar na loja ativo, com confirmação e caixa de conferência", () => {
    const html = render(completo());
    const publish = buttons(html).find((b) => b.label === "Publicar na loja");
    expect(publish?.disabled).toBe(false);
    expect(html).toContain("<dialog");
    expect(html).toContain("Confirmo que preço, medidas, especificações e fotos foram verificados.");
    expect(html).not.toContain("Falta para publicar");
  });

  it("rascunho incompleto: botão desativado e a lista do que falta, da mesma regra do editor", () => {
    const product = completo({ description: null, media: [] });
    const html = render(product);
    expect(buttons(html).find((b) => b.label === "Publicar na loja")?.disabled).toBe(true);
    expect(html).toContain("Falta para publicar:");
    for (const issue of publishIssues(product)) expect(html).toContain(issue.message);
    expect(html).not.toContain("<dialog");
  });

  it("demonstração: não publica", () => {
    const html = render(completo({ isDemo: true }));
    expect(buttons(html).find((b) => b.label === "Publicar na loja")?.disabled).toBe(true);
    expect(html).toContain("Produto de demonstração não pode ser publicado");
  });

  it("publicado: Tirar da loja, com confirmação", () => {
    const html = render(completo({ status: "published" }));
    expect(buttons(html).find((b) => b.label === "Tirar da loja")?.disabled).toBe(false);
    expect(html).toContain("volta para rascunho");
    expect(buttons(html).some((b) => b.label === "Publicar na loja")).toBe(false);
  });

  it("arquivado: nada", () => {
    expect(render(completo({ status: "archived" }))).toBe("");
  });
});

describe("lista /admin/produtos", () => {
  async function renderPage() {
    const el = await AdminProductsPage({ searchParams: Promise.resolve({}) } as never);
    return renderToStaticMarkup(createElement(AppRouterContext.Provider, { value: router as never }, el));
  }

  it("admin vê o botão em cada produto (menos arquivado)", async () => {
    state.list = [
      completo({ id: "00000000-0000-4000-8000-000000000201", name: "Rascunho Completo" }),
      completo({ id: "00000000-0000-4000-8000-000000000202", name: "Na Loja", status: "published" }),
      completo({ id: "00000000-0000-4000-8000-000000000203", name: "Guardado", status: "archived" }),
    ];
    const html = await renderPage();
    expect(html.match(/data-testid="acao-loja"/g)).toHaveLength(2);
    expect(html).toContain("Publicar na loja");
    expect(html).toContain("Tirar da loja");
  });

  it("editor não vê os botões", async () => {
    state.role = "editor";
    state.list = [completo(), completo({ id: "00000000-0000-4000-8000-000000000202", status: "published" })];
    const html = await renderPage();
    expect(html).not.toContain("acao-loja");
    expect(html).not.toContain("Publicar na loja");
    expect(html).not.toContain("Tirar da loja");
  });
});
