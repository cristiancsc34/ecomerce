import type { PaymentProvider } from "./types";

/**
 * Modo simulado: a "página do provedor" é uma página da própria loja
 * (/pagamento-simulado/...) com os botões Aprovar e Recusar. Serve para testar o
 * fluxo inteiro na prévia (pedido → pagar → pedido pago → avisos e Trama) sem
 * conta em banco. Nunca liga na produção da Vercel (lib/payments/config.ts) e a
 * página avisa em destaque que é um teste.
 */
export function createSimulatedProvider(): PaymentProvider {
  return {
    id: "simulado",
    label: "Simulado (teste)",
    async createCharge(input) {
      return { providerChargeId: input.reference, checkoutUrl: `/pagamento-simulado/${encodeURIComponent(input.reference)}`, expiresAt: null };
    },
    async parseWebhook() {
      // O resultado vem dos botões da página simulada (lib/orders/payment-actions.ts), não de aviso externo.
      return null;
    },
  };
}
