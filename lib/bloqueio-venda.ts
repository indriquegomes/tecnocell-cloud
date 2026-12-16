// CLIENTE BLOQUEADO PARA COMPRA — o PDV recusa a venda até liberar pela senha.
//
// Duas coisas parecidas e diferentes:
//   `nao_vender`      → tarja de AVISO no PDV, a venda continua
//   `bloqueado_venda` → a venda NÃO conclui; só a senha de liberação da loja
//                       (`lojas.senha_desconto`) libera, e a liberação fica em
//                       `bloqueios_liberados` com quem liberou.
//
// Função pura de propósito: o teste roda sem banco (test/bloqueio-venda.test.ts).

import { chaveNome } from '@/lib/pessoa-por-nome'

export type ClienteBloqueio = {
  bloqueado?: boolean | null
  /** motivo escrito na ficha (`pessoas.nao_vender_motivo`) */
  motivo?: string | null
}

/**
 * Devolve a mensagem que impede a venda, ou null quando pode vender.
 * @param liberado já veio com a senha de liberação da loja conferida no servidor
 */
export function erroClienteBloqueado(cliente: ClienteBloqueio | null | undefined, liberado: boolean): string | null {
  if (!cliente?.bloqueado) return null
  if (liberado) return null
  const motivo = (cliente.motivo ?? '').trim()
  return `Cliente BLOQUEADO para compra${motivo ? `: ${motivo}` : ''}. `
    + 'A venda só sai com a senha de liberação da loja — e fica registrado quem liberou.'
}

export type CadastroCliente = {
  nome?: string | null
  /** `pessoas.ativo` — cadastro inativado sai das telas de atendimento */
  ativo?: boolean | null
  /** `pessoas.bloqueado_venda` */
  bloqueado?: boolean | null
  /** `pessoas.nao_vender_motivo` */
  motivo?: string | null
}

/**
 * Motivo para o cadastro não receber atendimento novo (OS) — ou null, quando pode.
 *
 * É diferente de `erroClienteBloqueado`: ali existe a senha de liberação da loja, que
 * libera a VENDA. Aqui não há senha — cadastro inativo ou bloqueado simplesmente não
 * ganha ordem de serviço nova. A trava mora na PESSOA, então vale na OS das duas lojas;
 * esconder o cliente da busca sozinho não resolve, porque o nome digitado à mão abriria
 * OS com `pessoa_id` nulo, por fora do bloqueio.
 */
export function erroCadastroSemAtendimento(cadastro: CadastroCliente | null | undefined): string | null {
  if (!cadastro) return null
  const motivo = (cadastro.motivo ?? '').trim()
  if (cadastro.bloqueado === true) {
    return `Cliente BLOQUEADO para venda${motivo ? `: ${motivo}` : ''}. Não é possível abrir atendimento novo.`
  }
  if (cadastro.ativo === false) {
    return `Cadastro de ${cadastro.nome?.trim() || 'cliente'} está INATIVO. Reative o cadastro antes de abrir atendimento.`
  }
  return null
}

/**
 * Diz se o nome digitado à mão aponta para um cadastro conhecido.
 *
 * Casa pelo nome inteiro e também por começo de nome, em limite de palavra: quem atende
 * digita "ALMA TECH" e o cadastro é "ALMA TECH ACESSÓRIOS". Meia palavra não identifica
 * ninguém ("ALMA TECHS" não casa com "ALMA TECH ACESSÓRIOS"). Pontuação não conta, então
 * "DR CELL" casa com "DR.CELL" e "VIDEO SAT S C LTDA" casa com "VIDEO SAT S/C LTDA".
 * É usado só contra cadastro inativo ou bloqueado — é o que impede abrir OS com
 * `pessoa_id` nulo digitando o nome de quem está barrado.
 *
 * ponytail: o começo de nome só casa com 3 letras ou mais, então um cadastro barrado de
 * nome curtíssimo ("DR") digitado pela metade escapa. O custo de baixar esse piso é
 * barrar cliente legítimo com nome começando pelas mesmas 2 letras — pior negócio.
 */
export function nomePareceCadastro(
  nomeDigitado: string | null | undefined,
  nomeCadastro: string | null | undefined,
): boolean {
  const limpar = (v: string | null | undefined) => chaveNome(v).replace(/[^a-z0-9]+/g, ' ').trim()
  const digitado = limpar(nomeDigitado)
  const cadastro = limpar(nomeCadastro)
  if (digitado.length < 2 || cadastro.length < 2) return false
  if (digitado === cadastro) return true
  const [menor, maior] = digitado.length <= cadastro.length ? [digitado, cadastro] : [cadastro, digitado]
  if (menor.length < 3 || !maior.startsWith(menor)) return false
  return !/[a-z0-9]/.test(maior[menor.length] ?? '')
}
