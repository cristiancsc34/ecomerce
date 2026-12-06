import type { ShippingOption } from "@/lib/shipping/types";

/**
 * Formas de entrega da COMPRA DE DEMONSTRAÇÃO (vitrine temporária, ver config/demonstracao.ts).
 *
 * Mostram como a escolha do frete funciona, sem inventar nada: valor "a combinar" (null) e nenhum prazo (null). Os
 * dois tipos existem no sistema: a entrega da loja, por região, cadastrada no painel (Entrega e avisos), e a cotação
 * de transportadora pelo CEP e pelas caixas do produto (Melhor Envio). A retirada continua sendo a opção "Retirar na
 * loja" do formulário.
 */
export const DEMO_SHIPPING_OPTIONS: ShippingOption[] = [
  {
    id: "demonstracao:entrega-da-loja",
    name: "Entrega da loja",
    method: "entrega_propria",
    priceCents: null,
    daysMin: null,
    daysMax: null,
    details: "Exemplo: o valor e o prazo aparecem aqui quando a loja cadastrar as regiões de entrega no painel.",
  },
  {
    id: "demonstracao:transportadora",
    name: "Transportadora",
    method: "transportadora",
    priceCents: null,
    daysMin: null,
    daysMax: null,
    details: "Exemplo: a cotação pelo CEP e pelas medidas da caixa aparece aqui quando a integração for ligada.",
  },
];
