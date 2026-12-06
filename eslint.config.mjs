import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Builds e relatórios de teste
    ".next-e2e-*/**",
    "test-results/**",
    "playwright-report/**",
    "playwright-report-demonstracao/**",
    "supabase/.temp/**",
    // Ambiente Python e modelos do estúdio de IA (não versionados)
    ".venv-ai/**",
    "ai/vendor/**",
    "ai/models/**",
  ]),
]);

export default eslintConfig;
