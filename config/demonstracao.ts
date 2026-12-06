/**
 * VITRINE DE DEMONSTRAÇÃO (temporária).
 *
 * Ligada, os produtos da lista abaixo (hoje só a Poltrona Azul) aparecem na loja — início, lista, categoria e página
 * do produto — e dá para testar a compra inteira: sacola, CEP, entrega, pagamento e acompanhamento das etapas. Tudo
 * marcado como demonstração, SEM preço, SEM cobrança e SEM gravar pedido no banco (nada vai para o painel).
 *
 * COMO TIRAR DO AR (quando os produtos de verdade entrarem), qualquer um dos dois:
 *   1. trocar `VITRINE_DEMONSTRACAO_LIGADA` para `false` aqui e publicar; ou
 *   2. na Vercel, criar a variável `VITRINE_DEMONSTRACAO=0` e publicar de novo.
 * Desligada, a poltrona some da loja, a página /demonstracao/pedido responde "não encontrada" e quem tinha a poltrona
 * na sacola vê o aviso de item indisponível. Para apagar o código depois, ver docs/DEMONSTRACAO.md.
 *
 * Só no servidor: o navegador recebe o resultado pelo catálogo (`demoCheckout` no produto e na cotação da sacola).
 */

/** Chave geral da vitrine de demonstração. */
export const VITRINE_DEMONSTRACAO_LIGADA = true;

/** Produtos de demonstração (slugs de lib/catalog/demo-data.ts) que aparecem na loja enquanto a vitrine está ligada. */
export const PRODUTOS_DA_VITRINE: readonly string[] = ["poltrona-azul"];

/** A vitrine está ligada? `VITRINE_DEMONSTRACAO=0` (ou `=1`) na Vercel vale mais que a constante acima. */
export function vitrineDemonstracaoLigada(env: NodeJS.ProcessEnv = process.env): boolean {
  const value = env.VITRINE_DEMONSTRACAO?.trim().toLowerCase();
  if (value === "0" || value === "false") return false;
  if (value === "1" || value === "true") return true;
  return VITRINE_DEMONSTRACAO_LIGADA;
}

/** Número que aparece no pedido de demonstração (não existe no banco). */
export const DEMO_ORDER_CODE = "DEMO";
