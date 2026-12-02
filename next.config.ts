import type { NextConfig } from "next";
import { indexingEnvAllowed } from "./config/site";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseOrigin = supabaseUrl ? new URL(supabaseUrl).origin : null;
const isDev = process.env.NODE_ENV !== "production";
// Supabase local (supabase start) roda em http://127.0.0.1: só nesse caso
// liberamos imagens de IP local e não forçamos HTTPS nas requisições.
const isLocalSupabase = supabaseOrigin ? /^http:\/\/(127\.0\.0\.1|localhost)(:|$)/.test(supabaseOrigin) : false;

// CSP pragmática: sem nonces (que forçariam renderização dinâmica em todas as
// rotas). Mesmo com 'unsafe-inline' em scripts, ela bloqueia frames, plugins,
// <base> e envio de formulários para outras origens, e restringe de onde vêm
// imagens, mídia, modelos 3D e conexões.
function contentSecurityPolicy() {
  const remote = supabaseOrigin ? ` ${supabaseOrigin}` : "";
  const directives = [
    "default-src 'self'",
    // 'wasm-unsafe-eval' libera só WebAssembly (não libera eval de JavaScript): o
    // visualizador 3D (model-viewer/three.js) usa para decodificar modelos.
    `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob:${remote}`,
    `media-src 'self' blob:${remote}`,
    `connect-src 'self' blob: data:${remote}${isDev ? " ws: wss:" : ""}`,
    "font-src 'self' data:",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];
  if (!isDev && !isLocalSupabase) directives.push("upgrade-insecure-requests");
  return directives.join("; ");
}

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy() },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  },
  ...(isDev
    ? []
    : [
        {
          key: "Strict-Transport-Security",
          value: "max-age=63072000; includeSubDomains",
        },
      ]),
];

const nextConfig: NextConfig = {
  // Permite builds separados (ex.: testes E2E em modo demonstração e com Supabase).
  distDir: process.env.NEXT_DIST_DIR || ".next",
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  images: {
    formats: ["image/avif", "image/webp"],
    dangerouslyAllowLocalIP: isLocalSupabase,
    remotePatterns: supabaseOrigin
      ? [
          {
            protocol: new URL(supabaseOrigin).protocol.replace(":", "") as
              | "http"
              | "https",
            hostname: new URL(supabaseOrigin).hostname,
            port: new URL(supabaseOrigin).port,
            pathname: "/storage/v1/object/public/**",
          },
        ]
      : [],
  },
  experimental: {
    serverActions: {
      // Uploads passam pela Server Action para validação no servidor.
      // 4 MB de arquivo + folga para o multipart. A Vercel limita o corpo
      // das funções a 4,5 MB, por isso o limite de arquivo é 4 MB.
      bodySizeLimit: "4.4mb",
    },
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Trava de indexação fechada (issue #17): além do meta robots, o cabeçalho vale para
      // tudo (páginas, sitemap, imagens, arquivos 3D). O robots.txt continua liberado para o
      // Google conseguir ler o noindex. Lido no build: trocar ALLOW_INDEXING exige novo deploy.
      ...(indexingEnvAllowed() ? [] : [{ source: "/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] }]),
      // Arquivo do iPhone (AR Quick Look): o tipo certo para o Safari reconhecer o .usdz.
      { source: "/:path*.usdz", headers: [{ key: "Content-Type", value: "model/vnd.usdz+zip" }] },
    ];
  },
};

export default nextConfig;
