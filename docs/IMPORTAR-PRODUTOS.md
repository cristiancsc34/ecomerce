# Subir o catálogo por planilha

Para cadastrar muitos produtos de uma vez (por exemplo, quando a lista do fornecedor chegar em cima da hora).
Tudo entra como **rascunho**: nada vai para a loja antes de você conferir e publicar.

## Passo a passo (uns 10 minutos para 50 produtos)

1. Painel → **Produtos** → **Importar planilha** → **Baixar modelo da planilha**.
2. Abra no Excel ou no Google Planilhas. Apague as linhas de EXEMPLO (a conferência recusa qualquer linha cujo nome
   comece com "EXEMPLO") e preencha uma linha por produto.
3. Salve como **CSV** (Excel: "CSV (separado por ponto e vírgula)"; Google: Arquivo → Fazer download → CSV).
4. Junte as fotos numa pasta, com os mesmos nomes que estão na coluna `fotos`.
5. No painel, escolha o CSV e as fotos. Confira o relatório: os erros dizem a linha e o que corrigir.
6. Corrija o que for preciso na planilha e escolha de novo. Quando estiver limpo, clique em **Importar**.
7. Abra cada produto, confira a pré-visualização e publique.

Importar de novo a mesma planilha **atualiza** os rascunhos com o mesmo slug. Produto já publicado não é tocado
(o relatório avisa); mude esse pelo painel.

## Colunas

Obrigatórias: `nome` e `categoria` (o nome ou o slug de uma categoria que já existe no painel), e `fotos_alt` quando
houver `fotos`. O resto é opcional: campo vazio fica fora da loja. Os exemplos abaixo mostram só o formato; preencha
com os dados reais do fornecedor.

| Coluna | Exemplo | Observação |
| --- | --- | --- |
| `nome` | Poltrona Azul | |
| `slug` | poltrona-azul | Endereço da página. Vazio: gerado a partir do nome |
| `categoria` | Cadeiras e poltronas | Precisa existir no painel |
| `resumo` | Poltrona com estrutura clara | Até 240 caracteres |
| `descricao` | Texto completo | Só dados confirmados com o fabricante |
| `preco` | 1234,56 (formato) | Sem preço: entra, mas não pode ser publicado |
| `preco_de` | 1234,56 (formato) | Só se for maior que o preço e for real |
| `estoque` | número inteiro | Inteiro. Vazio = não controlado |
| `sku` | POL-AZ-01 | |
| `altura_cm`, `largura_cm`, `profundidade_cm`, `peso_kg` | 12,5 (formato) | Números (vírgula ou ponto) |
| `materiais` | Material 1\|Material 2 | Lista separada por \| |
| `tecido`, `garantia` | texto do fabricante | |
| `cuidados` | Cuidado 1\|Cuidado 2 | Lista separada por \| |
| `firmeza` | medio-firme | Colchões: macio, medio-macio, medio, medio-firme, firme |
| `fotos` | frente.jpg\|lado.jpg | Nomes dos arquivos, na ordem. A primeira vira a principal |
| `fotos_alt` | Poltrona vista de frente\|Poltrona vista de lado | **Obrigatória quando há fotos:** um texto por foto, na mesma ordem (acessibilidade e Google) |

### Variações (tamanho ou cor)

Repita o produto em várias linhas (mesmo `nome` ou `slug`), uma por variação. As colunas do produto valem pela
primeira linha. Cada variação precisa de nome e preço.

| Coluna | Exemplo |
| --- | --- |
| `variacao` | Casal |
| `variacao_tamanho` | casal (solteiro, solteiro-king, casal, queen, king) |
| `variacao_cor` | #2F3E62 |
| `variacao_preco` | 1234,56 (formato) |
| `variacao_estoque` | número inteiro |
| `variacao_sku`, `variacao_largura_cm`, `variacao_comprimento_cm` | |

## Fotos

- JPG, PNG, WebP ou AVIF, até 4 MB cada e com pelo menos 500 px no lado menor.
- Sobem depois dos produtos, uma por uma. Foto que falhar aparece no relatório final; envie de novo pela página do
  produto.
- Cada foto precisa de um texto alternativo descritivo em `fotos_alt` (pelo menos 5 letras). Faltou texto para alguma
  foto: o produto não entra e o relatório mostra a linha.
- O estúdio (fundo limpo, fotos de catálogo e 3D) continua na página de cada produto.

## Limites

Até 1.000 linhas e 300 produtos por planilha. Acima disso, divida em partes.
