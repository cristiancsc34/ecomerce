import { expect, test, type Page } from "@playwright/test";

/**
 * Compra de demonstração (vitrine temporária, config/demonstracao.ts): a Poltrona Azul do início à entrega.
 * Nada de preço inventado em nenhuma tela, nada de pedido no banco.
 */

/** Abre a poltrona e espera a cópia escondida do Next (fallback do Suspense) sair antes de mexer no painel. */
async function openProduct(page: Page) {
  await page.goto("/produtos/poltrona-azul");
  await expect(page.getByTestId("preco-atual")).toHaveCount(1, { timeout: 15_000 });
}

/** Nenhum valor em reais na área principal da página (a demonstração não tem preço). */
async function expectNoMoney(page: Page) {
  await expect(page.locator("main")).not.toContainText("R$");
}

test("a poltrona aparece na loja como demonstração, fora do Google", async ({ page }) => {
  await page.goto("/");
  const card = page.getByRole("article").filter({ has: page.getByRole("link", { name: "Poltrona Azul Estrutura Clara", exact: true }) });
  await expect(card.getByText("Demonstração", { exact: true })).toBeVisible();
  await expect(card.getByText("Demonstração, sem preço")).toBeVisible();

  await openProduct(page);
  await expect(page.getByTestId("preco-atual")).toHaveText("Demonstração, sem preço");
  await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute("content", /noindex/);
  await expectNoMoney(page);
});

test("compra de demonstração do produto à entrega, sem preço e sem pedido no banco", async ({ page }) => {
  test.setTimeout(120_000);

  // 1. Produto → sacola.
  await openProduct(page);
  await expect(page.getByText("Produto de demonstração: teste a compra do começo ao fim.")).toBeVisible();
  await page.getByRole("button", { name: "Comprar agora" }).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/\/carrinho$/);

  // 2. Sacola: aviso de demonstração, frete de exemplo sem valor, sem total.
  await expect(page.getByText("Compra de demonstração")).toBeVisible();
  await expect(page.getByRole("link", { name: "Poltrona Azul Estrutura Clara" })).toBeVisible();
  await page.getByLabel("CEP para calcular o frete").fill("01001000");
  await page.getByRole("button", { name: "Calcular" }).click();
  await expect(page.getByText("Entrega da loja")).toBeVisible();
  await expect(page.getByText("A combinar").first()).toBeVisible();
  await expectNoMoney(page);
  await page.getByRole("link", { name: "Finalizar compra" }).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/\/finalizar$/);

  // 3. Checkout de demonstração: os mesmos campos e validações do real.
  await expect(page.getByText("Preencha para ver como a compra pelo site funciona.")).toBeVisible();
  await page.getByRole("button", { name: "Enviar pedido de demonstração" }).click();
  await expect(page.getByRole("heading", { name: /Revise \d+ campos/ })).toBeVisible();

  await page.getByLabel("Nome completo").fill("Ana Teste");
  await page.getByLabel("Celular com WhatsApp").fill("(11) 98765-4321");
  await page.getByLabel("CEP", { exact: true }).fill("01001-000");
  // A busca do CEP pode ou não responder (rede): o endereço é preenchido à mão de qualquer jeito.
  await expect(page.locator("#checkout-cep-status")).not.toHaveText("Buscando endereço…", { timeout: 15_000 });
  await page.getByLabel("Rua").fill("Praça da Sé");
  await page.getByLabel("Número").fill("100");
  await page.getByLabel("Bairro").fill("Sé");
  await page.getByLabel("Cidade").fill("São Paulo");
  await page.getByLabel("UF").fill("SP");
  await page.getByRole("radio", { name: /Entrega da loja/ }).check();
  await page.getByRole("radio", { name: "Pix" }).check();
  await page.getByLabel("Aceito que a loja fale comigo pelo WhatsApp sobre este pedido.").check();
  await page.getByLabel(/Li as políticas de/).check();
  await expectNoMoney(page);
  await page.getByRole("button", { name: "Enviar pedido de demonstração" }).click();

  // 4. Página do pedido de demonstração: pagamento e etapas da entrega, simulados.
  await expect(page).toHaveURL(/\/demonstracao\/pedido$/);
  await expect(page.getByRole("heading", { name: "Pedido de demonstração enviado!" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Pagamento por pix" })).toBeVisible();
  await expect(page.getByText("Demonstração: sem preço e sem cobrança.")).toBeVisible();
  await expectNoMoney(page);

  const simulation = page.getByTestId("simulacao");
  await simulation.getByRole("button", { name: "Simular pagamento aprovado" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Pagamento confirmado" })).toBeVisible();
  for (const [button, status] of [
    ["Simular: Começar a preparar", "Em preparação"],
    ["Simular: Agendar a entrega", "Enviado"],
    ["Simular: Saiu para entrega", "Saiu para entrega"],
    ["Simular: Marcar como entregue", "Entregue"],
  ] as const) {
    await simulation.getByRole("button", { name: button }).click();
    await expect(page.getByRole("heading", { level: 1, name: status, exact: true })).toBeVisible();
  }
  await expect(simulation.getByRole("heading", { name: "Fim da demonstração" })).toBeVisible();
  await expectNoMoney(page);

  // A sacola foi esvaziada (como numa compra de verdade).
  await page.goto("/carrinho");
  await expect(page.getByRole("heading", { name: "Sua sacola está vazia" })).toBeVisible();
});

test("retirada na loja: etapas da retirada", async ({ page }) => {
  await openProduct(page);
  await page.getByRole("button", { name: "Comprar agora" }).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/\/carrinho$/);
  await page.getByRole("link", { name: "Finalizar compra" }).filter({ visible: true }).first().click();
  await page.getByLabel("Nome completo").fill("Ana Teste");
  await page.getByLabel("Celular com WhatsApp").fill("(11) 98765-4321");
  await page.getByRole("radio", { name: "Retirar na loja" }).check();
  await page.getByRole("radio", { name: "Boleto" }).check();
  await page.getByLabel("Aceito que a loja fale comigo pelo WhatsApp sobre este pedido.").check();
  await page.getByLabel(/Li as políticas de/).check();
  await page.getByRole("button", { name: "Enviar pedido de demonstração" }).click();

  await expect(page.getByRole("heading", { name: "Pagamento por boleto" })).toBeVisible();
  const simulation = page.getByTestId("simulacao");
  await simulation.getByRole("button", { name: "Simular pagamento aprovado" }).click();
  await simulation.getByRole("button", { name: "Simular: Começar a preparar" }).click();
  await simulation.getByRole("button", { name: "Simular: Cliente retirou" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Entregue", exact: true })).toBeVisible();
});

test("sem pedido aberto: a página leva de volta à poltrona", async ({ page }) => {
  await page.goto("/demonstracao/pedido");
  await expect(page.getByText("Nenhum pedido de demonstração aberto neste navegador.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Testar a compra" })).toHaveAttribute("href", "/produtos/poltrona-azul");
});
