import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { ACCOUNTS } from "./tests/e2e-supabase/accounts";

/**
 * E2E do PAINEL contra um Supabase real rodando localmente:
 *
 *   npm run db:start      # sobe Postgres, Auth, REST e Storage (Docker)
 *   npm run db:reset      # aplica migrações + seed
 *   npm run test:e2e:supabase
 *
 * Usa .env.local (NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY e
 * SUPABASE_SERVICE_ROLE_KEY do `supabase status`). O global setup cria as
 * contas de teste da equipe.
 */
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const PORT = 3201;
/** Onde o ViaCEP falso anota cada consulta (o teste do checkout conta as chamadas). */
const VIACEP_LOG = path.join(tmpdir(), "viacep-falso.log");
/** Onde o teste marca Pix e links como pagos ou vencidos na Blu falsa (tests/e2e-supabase/blu-falso.mjs). */
const BLU_FALSO_DIR = path.join(tmpdir(), "blu-falso");
/**
 * PIN do painel SÓ para o servidor deste teste (lib/admin/pin.ts liga o PIN
 * apenas com as três variáveis). É o PIN que admin.spec.ts digita, e a conta é
 * a de admin criada pelo global setup no Supabase local. Nada disso vale na
 * Vercel nem em produção.
 */
const PIN_DE_TESTE = "1234";

export default defineConfig({
  testDir: "tests/e2e-supabase",
  globalSetup: "./tests/e2e-supabase/global-setup.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: "list",
  timeout: 60_000,
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    locale: "pt-BR",
    ...devices["Desktop Chrome"],
  },
  webServer: {
    command: `npx next build && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 300_000,
    env: {
      NEXT_DIST_DIR: ".next-e2e-supabase",
      CATALOG_SOURCE: "supabase",
      NEXT_PUBLIC_SITE_URL: `http://localhost:${PORT}`,
      NEXT_TELEMETRY_DISABLED: "1",
      // Sem IA na nuvem: o teste confere a fila esperando, sem gastar APIs pagas.
      AI_CLOUD: "0",
      // Busca de CEP e Blu simuladas (tests/e2e-supabase/viacep-falso.mjs e blu-falso.mjs): nenhum teste chama o
      // ViaCEP ou a Blu de verdade.
      NODE_OPTIONS: "--import ./tests/e2e-supabase/viacep-falso.mjs --import ./tests/e2e-supabase/blu-falso.mjs",
      VIACEP_FALSO_LOG: VIACEP_LOG,
      // Pagamento online pela Blu (homologação, endereço interceptado pela Blu falsa). Valores só de teste.
      PAYMENT_PROVIDER: "blu",
      BLU_AMBIENTE: "homologacao",
      BLU_API_TOKEN: "token-da-blu-falsa",
      BLU_WEBHOOK_SECRET: "segredo-e2e-blu-com-mais-de-24-caracteres",
      BLU_FALSO_DIR,
      // Entrada por PIN ligada só aqui (o teste "PIN: errado mostra erro; 1234 entra no painel").
      ADMIN_PIN: PIN_DE_TESTE,
      ADMIN_PIN_EMAIL: ACCOUNTS.admin.email,
      ADMIN_PIN_PASSWORD: ACCOUNTS.admin.password,
    },
  },
});
