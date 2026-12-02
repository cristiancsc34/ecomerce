import { PaymentConfigError, type PaymentProvider } from "./types";

/**
 * Banco Blue: integração a fazer quando a documentação da API chegar.
 * Implementar aqui `createCharge` (criar a cobrança e devolver o link da página
 * segura do banco) e `parseWebhook` (conferir a assinatura do aviso e consultar a
 * situação na API), seguindo lib/payments/mercadopago.ts como exemplo. Depois,
 * tirar o bloqueio do Blue em lib/payments/config.ts. Nada aqui inventa a API.
 */
export function createBlueProvider(): PaymentProvider {
  const missing = () => {
    throw new PaymentConfigError("Integração do Blue ainda não implementada (falta a documentação da API).");
  };
  return { id: "blue", label: "Banco Blue", createCharge: missing, parseWebhook: missing };
}
