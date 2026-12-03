# Referências de UX (pesquisa de 27/10/2026)

Padrões observados em lojas de colchões, usados como **inspiração** — sem copiar identidade, textos, imagens ou
código. [V] = verificado na página; [I] = inferência. Páginas mudam com frequência.

> Pesquisa da primeira versão da loja, quando ela vendia colchões. As páginas `/comparar` e `/guia` citadas abaixo
> saíram com a vitrine estilo marketplace e não existem mais no código.

## O que aplicamos

| Padrão observado | Onde aparece | Como entrou na AzConfort |
| --- | --- | --- |
| Escala de firmeza visual (eixo Macio → Firme) | Zissou [V], Saatva [V] | Escala de 5 níveis com texto, nos cards e na página de produto |
| Seletor de tamanho com medidas em cm junto ao preço | Saatva [V], Simba [V], Casper [V] | Cartões de tamanho com nome, cm e preço; tabela de medidas |
| Comparativo entre modelos (firmeza, altura, tecido, camadas) | Zissou [V], Casper [V] | Página `/comparar`, só com dados confirmados (“a confirmar” no resto) |
| Quiz/guia por posição de dormir | Zissou, Casper, Orthocrin [V] | `/guia` com 3 perguntas, sem captura de e-mail, funciona sem JavaScript |
| Barra fixa de compra no celular | Saatva, Purple, Casper, Castor [V] | Barra fixa aparece quando o botão principal sai da tela |
| Garantia e cuidados por componente | Castor, Ortobom [V] | Campos de garantia, materiais, camadas e cuidados (só se confirmados) |
| Peso máximo por lado no FAQ | Zissou [V] | Possível via “Outras especificações” e FAQ do produto |
| Filtros com contagem e “Limpar tudo” | Castor [V], Ortobom [V] | Filtros com contagem, chips removíveis e “Limpar tudo” |

## Medidas brasileiras (L × C, cm)

Solteiro 88×188 · Casal 138×188 · Queen 158×198 · King 193×203 — consistentes em Zissou, Orthocrin, Probel e Castor [V].
**Divergências**: “King BR” 178×198 (Zissou); solteirão 96×203 (Zissou) ou 100×200 (Probel). Por isso mostramos sempre
os centímetros e avisamos para conferir a base da cama. [I]

## Anti-padrões evitados

- Preço “de” inflado e “% OFF” sem base (Probel, Casper “Comp. Value”) [V] → o banco só aceita preço “de” maior que o
  atual, e o painel orienta a usar apenas preço real praticado.
- Contagem regressiva e “Só nesta semana” (Ortobom), “Oportunidade única” (Orthocrin) [V] → a barra de aviso é
  opcional e nunca usada para urgência fictícia.
- Seção de cuidados vazia (Zissou), campo Inmetro vazio (Ortobom) [V] → campos vazios simplesmente não aparecem.
- Termos inconsistentes (“100 noites” × “100 dias”) e altura ambígua (Castor: título 59 cm, ficha 32 cm) [V] →
  altura do colchão separada e rotulada; textos de política centralizados.
- “Frete grátis” sem CEP [I] → nenhum frete ou prazo exibido sem cálculo real.
- Avaliações só 5 estrelas [V] → não publicamos avaliações até existirem avaliações reais (com as negativas também).

## Fontes

- Zissou: <https://www.zissou.com.br/products/colchao-zissou-coral-firme-g3>, <https://www.zissou.com.br/pages/comparativo-colchoes>
- Saatva: <https://www.saatva.com/mattresses/saatva-classic>
- Casper: <https://www.casper.com/mattresses/casper-original>, <https://casper.com/pages/compare>
- Purple: <https://purple.com/mattresses/purple-bed>
- Simba: <https://simbasleep.com/products/simba-hybrid-pro-mattress>
- Castor: <https://lojacastor.com.br/colchoes-castor/colchao-castor-queen-size?cat=394>
- Ortobom: <https://www.ortobom.com.br/colchoes>, <https://www.ortobom.com.br/Content/Garantia>
- Orthocrin: <https://www.orthocrin.com.br>
- Probel: <https://www.probel.com.br>
