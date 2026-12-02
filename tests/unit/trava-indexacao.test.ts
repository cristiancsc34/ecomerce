import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import robots from "@/app/robots";
import { indexingAllowed, indexingEnvAllowed } from "@/config/site";
import { pageRobots, productStructuredDataAllowed, siteRobots } from "@/lib/seo/robots";

/**
 * Trava de indexação (issue #17): a loja só vai para o Google com ALLOW_INDEXING=true. Fechada, o robots.txt
 * continua liberando as páginas públicas (sem `Disallow: /`, para o Google conseguir ler o noindex), todas as
 * páginas saem com `noindex, nofollow` (meta e cabeçalho) e nada de JSON-LD de produto.
 */

const PRIVATE = ["/admin", "/api", "/carrinho", "/finalizar", "/pedido", "/conta", "/busca"];
const BASE = "https://www.azconfort.com.br";

async function headersFor(allow: string): Promise<{ source: string; headers: { key: string; value: string }[] }[]> {
  vi.stubEnv("ALLOW_INDEXING", allow);
  vi.resetModules();
  const { default: config } = await import("@/next.config");
  return config.headers!();
}

function robotsHeader(rules: { source: string; headers: { key: string; value: string }[] }[]): string | undefined {
  return rules.flatMap((r) => (r.source === "/:path*" ? r.headers : [])).find((h) => h.key === "X-Robots-Tag")?.value;
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", BASE);
  vi.stubEnv("CATALOG_SOURCE", "supabase");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("ALLOW_INDEXING", () => {
  it.each([[undefined], [""], ["false"], ["1"], ["sim"], ["yes"]])("%s mantém a trava fechada", (value) => {
    if (value === undefined) delete process.env.ALLOW_INDEXING;
    else vi.stubEnv("ALLOW_INDEXING", value);
    expect(indexingEnvAllowed()).toBe(false);
    expect(indexingAllowed()).toBe(false);
  });

  it.each([["true"], ["TRUE"], [" true "]])("%j abre a trava", (value) => {
    vi.stubEnv("ALLOW_INDEXING", value);
    expect(indexingAllowed()).toBe(true);
  });

  it("modo demonstração nunca abre, mesmo com ALLOW_INDEXING=true", () => {
    vi.stubEnv("ALLOW_INDEXING", "true");
    vi.stubEnv("CATALOG_SOURCE", "demo");
    expect(indexingAllowed()).toBe(false);
  });
});

describe("trava fechada", () => {
  beforeEach(() => vi.stubEnv("ALLOW_INDEXING", ""));

  it("robots.txt sem Disallow: /, com as páginas públicas liberadas, as privadas bloqueadas e sem sitemap", () => {
    const r = robots();
    expect(r.sitemap).toBeUndefined();
    const rules = Array.isArray(r.rules) ? r.rules : [r.rules];
    expect(rules).toHaveLength(1);
    expect(rules[0].allow).toBe("/");
    expect(rules[0].disallow).toEqual(PRIVATE);
    expect([rules[0].disallow].flat()).not.toContain("/");
  });

  it("meta robots noindex, nofollow em todas as páginas, inclusive as com produto", () => {
    expect(siteRobots()).toEqual({ index: false, follow: false });
    expect(pageRobots()).toEqual({ index: false, follow: false });
    expect(pageRobots(false)).toEqual({ index: false, follow: false });
  });

  it("sem JSON-LD de produto nem de lista", () => {
    expect(productStructuredDataAllowed()).toBe(false);
  });

  it("cabeçalho X-Robots-Tag: noindex, nofollow em todas as respostas", async () => {
    expect(robotsHeader(await headersFor(""))).toBe("noindex, nofollow");
  });
});

describe("trava aberta (ALLOW_INDEXING=true)", () => {
  beforeEach(() => vi.stubEnv("ALLOW_INDEXING", "true"));

  it("robots.txt de antes: Allow, Disallow só das privadas e linha do sitemap", () => {
    const r = robots();
    expect(r.sitemap).toBe(`${BASE}/sitemap.xml`);
    const rules = Array.isArray(r.rules) ? r.rules : [r.rules];
    expect(rules[0].allow).toBe("/");
    expect(rules[0].disallow).toEqual(PRIVATE);
  });

  it("meta index, follow no site; página vazia continua noindex", () => {
    expect(siteRobots()).toEqual({ index: true, follow: true });
    expect(pageRobots()).toBeUndefined();
    expect(pageRobots(false)).toEqual({ index: false, follow: true });
    expect(productStructuredDataAllowed()).toBe(true);
  });

  it("sem X-Robots-Tag nas páginas públicas (o painel segue com o próprio noindex no proxy)", async () => {
    expect(robotsHeader(await headersFor("true"))).toBeUndefined();
  });
});
