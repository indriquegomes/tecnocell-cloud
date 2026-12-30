// "Como funciona" da tela de Preços fora da escada — escrito para quem NUNCA viu
// a tela: quem abre pela primeira vez tem que entender em uma lida. Texto de
// operação (não muda número nem regra); a regra de verdade mora em
// lib/escada-preco.ts.
export function AjudaEscada() {
  return (
    <details className="rounded-2xl border border-blue-100 bg-blue-50/60 p-4 text-sm text-blue-900" open>
      <summary className="cursor-pointer font-semibold">Como funciona a correção de preço — passo a passo</summary>

      <div className="mt-3 space-y-3">
        <div>
          <p className="font-semibold">1. O que é a escada de preço</p>
          <p>
            Cada peça tem quatro preços: custo, tabela 1, tabela 2 e varejo. Eles têm que subir em ordem —
            o custo abaixo de todos, depois a tabela 1, depois a tabela 2, e o varejo por cima. Não existe
            porcentagem mínima nem margem obrigatória: a regra é só a ordem dos quatro degraus.
          </p>
        </div>

        <div>
          <p className="font-semibold">2. O que esta lista mostra</p>
          <p>
            Toda peça ativa cujo preço quebrou essa ordem, seja porque um degrau ficou no custo ou abaixo
            dele, seja porque um degrau ficou abaixo do anterior. A lista abre pela mais grave: primeiro o
            que vende abaixo do custo, e quanto maior o buraco, mais em cima. O número da direita de cada
            linha é o estoque, para achar a peça na prateleira.
          </p>
        </div>

        <div>
          <p className="font-semibold">3. Como corrigir a maioria dos casos</p>
          <p>
            Digite o código ou o nome da peça no campo de busca, ache a linha, troque o valor do degrau
            errado e clique em <b>Salvar preço</b>. A peça sai da lista na hora e o contador do topo
            diminui. Se o preço novo continuar fora da ordem, o sistema não salva e diz qual degrau furou —
            é só corrigir o valor e salvar de novo.
          </p>
        </div>

        <div>
          <p className="font-semibold">4. Quando o preço está fora da escada de propósito</p>
          <p>
            Se a peça está em promoção, queima de estoque, venda casada, desconto para cliente ou no
            desconto de 40% da tela sem garantia, abra <b>Não é preço errado? Explicar a quebra</b>,
            escolha o motivo, escreva a explicação e salve. Explicação em branco não vale: é a observação
            escrita que tira a peça da lista.
          </p>
        </div>

        <div>
          <p className="font-semibold">5. Quem pode salvar preço fora da escada</p>
          <p>
            Salvar um preço que continua fora da ordem é só do dono, e quando ele faz isso fica registrado
            como <b>liberado pelo dono</b>, com nome e hora. Nas outras telas, no cadastro de produto e na
            tabela de preço, qualquer pessoa que salve preço fora da escada precisa da senha de liberação
            do dono.
          </p>
        </div>

        <div>
          <p className="font-semibold">6. Dicas para ir mais rápido</p>
          <p>
            Marque <b>Só quem tem estoque</b> para atacar primeiro o que pode vender hoje; use o filtro de
            categoria para ir por família de peça; e busque pelo código da etiqueta, que é mais rápido que
            o nome.
          </p>
        </div>
      </div>
    </details>
  )
}
