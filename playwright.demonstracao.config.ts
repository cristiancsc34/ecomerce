import { defineConfig, devices } from "@playwright/test";

/**
 * E2E da COMPRA DE DEMONSTRAÇÃO (vitrine temporária, ver config/demonstracao.ts): a Poltrona Azul do produto à
 * entrega, sem preço e sem pedido no banco. Roda sem Supabase, com a vitrine ligada (o padrão). Quando a vitrine for
 * apagada, apagar este arquivo e tests/e2e-demonstracao junto (ver docs/DEMONSTRACAO.md).
 */
const PORT = 3102;

export default defineConfig({
  testDir: "tests/e2e-demonstracao",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never", outputFolder: "playwright-report-demonstracao" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    locale: "pt-BR",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: `npx next build && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 300_000,
    env: {
      NEXT_DIST_DIR: ".next-e2e-demonstracao",
      CATALOG_SOURCE: "demo",
      NEXT_PUBLIC_SUPABASE_URL: "",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "",
      NEXT_PUBLIC_SITE_URL: `http://localhost:${PORT}`,
      NEXT_TELEMETRY_DISABLED: "1",
      VITRINE_DEMONSTRACAO: "1",
    },
  },
});
