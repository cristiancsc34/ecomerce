# Frete grátis nas cidades atendidas (Paraná)

Decisão do Cristian (20/11/2026): a loja paga o frete, então ele é **grátis** para o cliente nas cidades que a
transportadora atende. Fora da lista, a entrega não fecha (a retirada na loja, se estiver ativa, continua valendo).

## Como funciona

- A lista fica em [`lib/shipping/served-cities.ts`](../lib/shipping/served-cities.ts): uma cidade por linha, por UF e
  transportadora. Acento e maiúsculas não importam. Lista vazia desliga a regra.
- O servidor descobre a cidade pelo CEP (ViaCEP) e confere na lista. O que o navegador manda como cidade não vale.
- Ficha do produto: selo "Frete grátis para cidades atendidas no Paraná" e consulta pelo CEP.
- Sacola e checkout: fora da lista aparece "Ainda não entregamos em Cidade/UF" e o pedido não fecha. CEP que não existe
  ou consulta fora do ar também não libera a compra.
- Nada de prazo inventado: o prazo só aparece se for cadastrado na forma de entrega do painel.

## Para ligar (uma vez, no painel)

O valor do frete continua vindo das formas de entrega do painel. Para o cliente ver **Grátis**:

1. Painel → **Entrega e avisos** → nova forma de entrega.
2. Nome: "Frete grátis (cidades atendidas)". Valor: **0**. Prazo: vazio (ou o que a transportadora confirmar).
3. CEPs atendidos: `80000-000 a 87999-999` (todo o Paraná; a lista de cidades faz o recorte).
4. Salvar. Pronto: CEP de cidade atendida mostra "Grátis"; o resto do PR e outros estados ficam bloqueados.

## Trocar ou incluir transportadora

Edite a lista: inclua uma área nova (`{ uf, transportadora, cidades: [...] }`) ou mude as cidades. Se a nova
transportadora cobrar frete, cadastre a forma de entrega com o valor no painel, ou ligue a cotação do Melhor Envio
([`FRETE-TRANSPORTADORAS.md`](FRETE-TRANSPORTADORAS.md)).

## Em aberto com o Cristian

- Curitiba entra? (a Valencia mandou só como rota a partir de Londrina; hoje está na lista).
- A lista certa tem 105 ou 109 municípios? Nome que não é município oficial (ex.: "Porto Sao Jose", "Adhemar de
  Barros") pode nunca bater com o CEP e bloquear sem querer.
- Aviso sobre escada e apartamento na ficha: só com texto aprovado por ele.

## Limite conhecido

Quem chamar a função do banco `place_site_order` direto (fora do site) ainda consegue registrar um pedido com frete "a
combinar" para qualquer CEP, como já acontece hoje. A loja vê no painel e cancela. Fechar isso exige uma migração.
