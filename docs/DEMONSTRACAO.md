# Vitrine de demonstração (temporária)

**Estado (06/12/2026):** ligada no código. Pedido do Cristian: deixar a Poltrona Azul na loja só para mostrar como a
compra vai funcionar, sem preço e de um jeito fácil de tirar quando os produtos de verdade entrarem.

## O que o visitante vê

| Onde | O que aparece |
| --- | --- |
| Início | A poltrona no banner, na vitrine (com o selo **Demonstração**) e no bloco “Gire em 3D” |
| Lista, categoria “Cadeiras e poltronas” e busca | A poltrona com “Demonstração, sem preço” |
| Página do produto | Fotos, 3D e “Ver no seu ambiente”. No lugar do preço: “Demonstração, sem preço”, e os botões **Comprar agora** e **Adicionar à sacola** funcionam |
| Sacola | Aviso “Compra de demonstração”, sem subtotal. A calculadora de frete mostra as formas de exemplo com valor **a combinar** |
| `/finalizar` | O checkout de verdade (mesmos campos, busca do CEP e validações), com o aviso de demonstração. As formas de entrega aparecem com valor “a combinar” e **sem prazo**. Botão: **Enviar pedido de demonstração** |
| `/demonstracao/pedido` | A página “Acompanhar pedido” do cliente, sem nenhum valor, mais um painel **Simulação da loja**: pagamento (Pix, cartão ou boleto, como vai funcionar com o pagamento online) e cada etapa da entrega com o nome do botão do painel (preparar, agendar, saiu para entrega, entregue; ou retirada) |

## O que ela NÃO faz

- **Não tem preço** nem valor nenhum: nenhuma tela mostra R$ para a poltrona (testado).
- **Não cobra:** não existe pagamento de verdade; o painel de simulação só explica como vai ser.
- **Não grava pedido:** nada vai para o banco, para o painel, para a Trama, por e-mail ou pelo WhatsApp. O pedido de
  demonstração fica só na aba do navegador (primeiro nome, bairro/cidade/UF, formas de entrega e pagamento e os itens;
  celular, e-mail e endereço completo não são guardados).
- **Não inventa prazo, data, frete ou rastreio:** frete “a combinar”, sem prazo, entrega sem data, transportadora sem
  código.
- **Fica fora do Google:** a página da poltrona e `/demonstracao/pedido` têm `noindex`, ficam fora do sitemap e dos dados
  estruturados.
- **Não mexe no checkout real:** sacola misturada (demonstração + produto real) não finaliza até tirar a poltrona; o
  pedido real continua igual.
- O assistente “Ajuda” sabe que a poltrona é demonstração e não está à venda.

## Como tirar do ar

Qualquer um dos dois (os dois precisam de uma publicação nova):

1. **No código:** em [`config/demonstracao.ts`](../config/demonstracao.ts), trocar `VITRINE_DEMONSTRACAO_LIGADA = true`
   para `false`.
2. **Na Vercel, sem mexer no código:** criar a variável `VITRINE_DEMONSTRACAO` com o valor `0` e publicar de novo.

Desligada: a poltrona some da loja, `/demonstracao/pedido` responde “não encontrada” e quem ainda tinha a poltrona na
sacola vê o aviso de item indisponível.

**Sozinho:** se a loja cadastrar um produto real com o mesmo endereço (`poltrona-azul`), o real aparece e a
demonstração some, mesmo com a vitrine ligada.

## Como apagar o código depois

Desligar já basta. Para limpar de vez:

- Apagar: `config/demonstracao.ts`, `lib/catalog/vitrine-demonstracao.ts`, `lib/demonstracao/`,
  `components/demonstracao/`, `app/(store)/demonstracao/`, `tests/unit/vitrine-demonstracao.test.ts`,
  `tests/e2e-demonstracao/`, `playwright.demonstracao.config.ts` e este arquivo.
- Tirar o script `test:e2e:demonstracao` do `package.json`, o passo dele no CI (`.github/workflows/ci.yml`), a linha
  `VITRINE_DEMONSTRACAO` do `.env.example` e do `playwright.config.ts`, e `/demonstracao` do `app/robots.ts`.
- Procurar `demoCheckout` no código e remover os trechos (catálogo, página do produto, card, sacola, checkout, resumo,
  frete, página do pedido e assistente). O TypeScript aponta o que sobrar.

## Onde está no código

| Peça | Arquivo |
| --- | --- |
| Chave e lista de produtos | `config/demonstracao.ts` |
| Poltrona no catálogo | `lib/catalog/vitrine-demonstracao.ts`, `lib/catalog/repository.ts` |
| Página do produto e card | `components/product/purchase-panel.tsx`, `price.tsx`, `product-card.tsx` |
| Sacola sem preço | `lib/cart/quote.ts`, `components/cart/cart-view.tsx` |
| Frete de exemplo | `lib/demonstracao/frete.ts`, `components/checkout/shipping-options.tsx` |
| Checkout de demonstração | `components/checkout/checkout-view.tsx`, `order-summary.tsx` |
| Pedido e simulação | `lib/demonstracao/pedido.ts`, `components/demonstracao/pedido-demonstracao.tsx`, `app/(store)/demonstracao/pedido/page.tsx`, `components/orders/order-tracking-view.tsx` (`demo`) |
| Testes | `tests/unit/vitrine-demonstracao.test.ts`, `tests/e2e-demonstracao/compra.spec.ts` (`npm run test:e2e:demonstracao`) |
