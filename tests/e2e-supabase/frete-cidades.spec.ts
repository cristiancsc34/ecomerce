import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { ACCOUNTS } from "./accounts";

/**
 * Cidades atendidas (issue #28), com o ViaCEP falso: CEP atendido (Maringá/PR, o padrão do falso) e CEPs fora da
 * lista (85801000 = Cascavel/PR e 01310100 = São Paulo/SP) na ficha, na sacola e no /finalizar. 00000000 = CEP não
 * encontrado. Nenhum pedido é enviado.
 */

const unique = Date.now().toString(36);
const slug = `frete-e2e-${unique}`;
const BADGE = "Frete grátis para cidades atendidas no Paraná";
let item: { productId: string; variantId: string | null };

const service = () =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

test.beforeAll(async ({ browser }) => {
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const login = await admin.auth.signInWithPassword(ACCOUNTS.admin);
  if (login.error) throw login.error;
  const db = service();
  const category = await db.from("categories").insert({ slug, name: `Frete E2E ${unique}`, sort_order: 999 }).select("id").single();
  if (category.error) throw category.error;
  const saved = await admin.rpc("save_product", {
    p_product_id: null,
    p_data: {
      name: `Frete E2E ${unique}`,
      slug,
      shortDescription: "Produto de teste",
      description: "Produto de teste do frete.",
      categoryId: category.data.id,
      priceCents: null,
      compareAtPriceCents: null,
      sku: null,
      stockQuantity: null,
      dimensions: {},
      attributes: {},
      faq: [],
      seoTitle: null,
      seoDescription: null,
      variants: [{ name: "Único", sku: null, priceCents: 100000, stockQuantity: null, size: null, widthCm: null, lengthCm: null }],
    },
  });
  if (saved.error) throw saved.error;
  const productId = saved.data as string;
  const media = await db.from("product_media").insert({
    product_id: productId,
    storage_path: `products/${productId}/foto.jpg`,
    media_type: "image",
    alt_text: "Foto do produto de teste do frete",
    is_primary: true,
    width: 1200,
    height: 900,
  });
  if (media.error) throw media.error;
  const published = await db.from("products").update({ status: "published" }).eq("id", productId);
  if (published.error) throw published.error;
  const variant = await db.from("product_variants").select("id").eq("product_id", productId).single();
  if (variant.error) throw variant.error;
  item = { productId, variantId: variant.data.id as string };

  // Renova o cache do catálogo público (salvar uma categoria no painel sem mudar nada).
  const page = await browser.newPage();
  await page.goto("/admin/login?modo=email");
  await expect(page.getByRole("button", { name: "Entrar" })).toBeEnabled();
  await page.getByLabel("E-mail").fill(ACCOUNTS.admin.email);
  await page.getByLabel("Senha").fill(ACCOUNTS.admin.password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Início" })).toBeVisible();
  await page.goto("/admin/categorias");
  const existing = page.locator("section[aria-labelledby=lista-categorias]");
  await existing.getByRole("button", { name: "Salvar", exact: true }).first().click();
  await expect(existing.getByText("Salvo.").first()).toBeVisible();
  await page.close();
});

test.afterAll(async () => {
  await service().from("products").delete().eq("slug", slug);
  await service().from("categories").delete().eq("slug", slug);
});

async function withCart(page: Page) {
  await page.addInitScript((line) => {
    window.localStorage.setItem("cuxoes:cart:v1", JSON.stringify([{ ...line, quantity: 1 }]));
  }, item);
}

/** Consulta de frete da ficha e da sacola: digita o CEP e toca em Calcular. */
async function estimate(page: Page, cep: string) {
  const input = page.getByLabel("CEP para calcular o frete");
  await input.fill(cep);
  await page.getByRole("button", { name: "Calcular", exact: true }).click();
}

test.use({ viewport: { width: 390, height: 844 } });

test("ficha: selo e consulta do CEP, atendido e fora da lista", async ({ page }) => {
  await page.goto(`/produtos/${slug}`);
  const frete = page.locator("#frete");
  await expect(frete.getByRole("heading", { name: BADGE })).toBeVisible();

  await estimate(page, "85801-000");
  await expect(frete.getByTestId("fora-da-area")).toContainText("Ainda não entregamos em Cascavel/PR");

  await estimate(page, "01310-100");
  await expect(frete.getByTestId("fora-da-area")).toContainText("Ainda não entregamos em São Paulo/SP");

  await estimate(page, "87013-000");
  await expect(frete.getByText("Calculando o frete…")).toHaveCount(0);
  await expect(frete.getByTestId("fora-da-area")).toHaveCount(0);
});

test("sacola: selo e consulta do CEP, atendido e fora da lista", async ({ page }) => {
  await withCart(page);
  await page.goto("/carrinho");
  await expect(page.getByText(`${BADGE}.`)).toBeVisible();

  await estimate(page, "85801-000");
  await expect(page.getByTestId("fora-da-area")).toContainText("Ainda não entregamos em Cascavel/PR");

  await estimate(page, "87013-000");
  await expect(page.getByText("Calculando o frete…")).toHaveCount(0);
  await expect(page.getByTestId("fora-da-area")).toHaveCount(0);
});

test("finalizar: fora da lista e CEP não encontrado bloqueiam o envio; cidade atendida libera", async ({ page }) => {
  await withCart(page);
  await page.goto("/finalizar");
  const send = page.getByRole("button", { name: "Enviar pedido" });
  await expect(send).toBeEnabled();
  const cep = page.getByLabel("CEP", { exact: true });
  const block = page.locator("#checkout-bloqueio");

  await cep.pressSequentially("85801000");
  await expect(page.getByLabel("Cidade")).toHaveValue("Cascavel");
  await expect(block).toContainText("Ainda não entregamos em Cascavel/PR");
  await expect(send).toBeDisabled();

  await cep.fill("");
  await cep.pressSequentially("01310100");
  await expect(block).toContainText("Ainda não entregamos em São Paulo/SP");
  await expect(send).toBeDisabled();

  await cep.fill("");
  await cep.pressSequentially("00000000");
  await expect(block).toContainText("CEP não encontrado");
  await expect(send).toBeDisabled();

  await cep.fill("");
  await cep.pressSequentially("87013000");
  await expect(page.getByLabel("Cidade")).toHaveValue("Maringá");
  await expect(block).toHaveCount(0);
  await expect(send).toBeEnabled();
});
