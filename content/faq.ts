/**
 * Perguntas frequentes da loja: as dúvidas de quem está comprando, com respostas
 * tiradas do que a loja faz de verdade (finalização, frete, pedido e políticas).
 * Nada de prazos, valores, garantias ou benefícios que não estejam confirmados.
 *
 * `checkoutEnabled` = a compra pelo site está ativa (banco e catálogo real configurados).
 * Sem ela, as respostas levam o cliente ao atendimento.
 */
export type FaqItem = { question: string; answer: string };

export function storeFaq({ checkoutEnabled }: { checkoutEnabled: boolean }): FaqItem[] {
  const comprar: FaqItem[] = checkoutEnabled
    ? [
        {
          question: "Como faço o pedido pelo site?",
          answer:
            "Na página do produto, toque em “Adicionar à sacola” ou “Comprar agora” e depois em “Finalizar compra”. Você informa seus dados, como quer receber e como quer pagar, e envia o pedido. Não precisa criar conta nem senha.",
        },
        {
          question: "Quais as formas de pagamento? Sou cobrado na hora?",
          answer:
            "Você escolhe entre Pix, cartão ou boleto. Nada é cobrado quando você envia o pedido: a loja confere os itens e a entrega, fala com você pelo WhatsApp e envia a cobrança pela forma que você escolheu.",
        },
        {
          question: "Quanto custa o frete e quanto tempo demora?",
          answer:
            "Digite seu CEP na sacola ou na finalização: aparecem as formas de entrega que atendem a sua região, com valor e prazo.\nSe ainda não houver frete cadastrado para o seu CEP, o valor e o prazo são combinados com você pelo WhatsApp, antes do pagamento.",
        },
        {
          question: "Posso retirar na loja?",
          answer:
            "Sim. Na finalização, escolha “Retirar na loja”. O dia e o horário da retirada são combinados com você pelo WhatsApp.",
        },
        {
          question: "Como acompanho meu pedido?",
          answer:
            "Depois de enviar o pedido, abre uma página com o número dele e cada etapa: recebido, pagamento confirmado, em preparação, enviado, saiu para entrega e entregue. Guarde esse link.\nVocê também pode consultar em “Acompanhar pedido”, no rodapé, com o número do pedido e o celular usado na compra.",
        },
        {
          question: "Preciso mudar o endereço ou a data da entrega. E agora?",
          answer:
            "Fale com o atendimento informando o número do pedido. A página do pedido também tem um atalho para pedir a mudança.",
        },
      ]
    : [
        {
          question: "Como faço para comprar?",
          answer:
            "A compra pelo site ainda não está ativa. Escolha os produtos, monte a sua sacola e fale com o atendimento para fechar o pedido.",
        },
        {
          question: "Quanto custa o frete e quanto tempo demora?",
          answer:
            "Informe seu CEP ao atendimento. O valor e o prazo da entrega são combinados com você antes do pagamento.",
        },
      ];

  return [
    ...comprar,
    {
      question: "O que preciso saber para o dia da entrega?",
      answer:
        "Deixe alguém maior de idade no endereço para receber. Confira o produto antes de assinar: se houver avaria, anote no comprovante e fotografe.\nMóvel grande: confira antes se ele passa pela porta, escada ou elevador. Na finalização há um campo para avisar a loja sobre andar, elevador ou escada estreita.",
    },
    {
      question: "Posso desistir da compra ou trocar o produto?",
      answer:
        "Em compras pela internet, você pode desistir em até 7 dias depois de receber o produto, sem precisar justificar, e recebe de volta o que pagou (art. 49 do Código de Defesa do Consumidor).\nSe o móvel tiver defeito, o prazo para reclamar é de 90 dias. Para pedir, fale com o atendimento. Os detalhes estão em “Trocas e devoluções”, no rodapé.",
    },
    {
      question: "Onde vejo medidas e materiais?",
      answer:
        "Na página de cada produto, quando já confirmados pela loja. Se a informação que você precisa não estiver lá, pergunte ao atendimento antes de comprar: não publicamos medida ou material sem confirmação.",
    },
    {
      question: "As fotos mostram o produto real?",
      answer:
        "Sim. As fotos são feitas a partir de fotos reais de cada peça, sempre nos mesmos ângulos (frente, ¾, lado e costas), e conferidas pela equipe antes de entrar na loja.",
    },
    {
      question: "Como funciona o 3D e o “Ver no seu ambiente”?",
      answer:
        "Nos produtos com o selo 3D, você gira e aproxima a peça para ver todos os lados. Em celulares compatíveis, “Ver no seu ambiente” usa a câmera para mostrar a peça no seu cômodo.\nO modelo 3D é ilustrativo: proporções e cores são aproximadas e não substituem as fotos e as medidas.",
    },
  ];
}
