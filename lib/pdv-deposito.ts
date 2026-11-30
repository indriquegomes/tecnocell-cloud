// DEPÓSITO DA VENDA — venda de balcão sai do depósito da LOJA.
//
// Em novembro/2026, em Teresópolis, 22 vendas (24 peças, R$ 2.348,00) saíram direto
// do depósito ESTOQUE — o de guarda — em vez de a peça ser transferida para a loja e
// vendida de lá. Como o PDV deixa escolher o depósito no cabeçalho, bastava trocar
// para o ESTOQUE para vender sem fazer a remessa. O efeito não é no dinheiro (a peça
// existia e saiu uma vez só): é no lugar. O guarda baixa sem documento e o balcão fica
// com saldo que não tem, e a conferência de estoque vira ajuste manual.
//
// Regra: quem não é master vende sempre pelo depósito padrão da loja. Trocar de
// depósito (venda de peça guardada, caso real) continua possível — pelo master.
//
// Função pura de propósito: o teste roda sem banco (test/pdv-deposito.test.ts).

export type DepositoDaVenda = {
  depositoId: string | null | undefined
  /** `lojas.deposito_padrao_id` — o depósito de balcão da loja */
  depositoPadraoLoja: string | null | undefined
  nomeDeposito?: string | null
  nomeDepositoPadrao?: string | null
  isMaster: boolean
}

export function erroDepositoDaVenda(e: DepositoDaVenda): string | null {
  if (!e.depositoId) return 'Depósito não selecionado'
  if (e.isMaster) return null
  // Loja sem depósito padrão configurado: não há como comparar, então não trava.
  if (!e.depositoPadraoLoja || e.depositoId === e.depositoPadraoLoja) return null

  const escolhido = e.nomeDeposito ? `"${e.nomeDeposito}"` : 'outro depósito'
  const certo = e.nomeDepositoPadrao ? `"${e.nomeDepositoPadrao}"` : 'o depósito da loja'
  return `Esta venda está saindo de ${escolhido}, que é depósito de guarda. Venda de balcão sai de ${certo}: `
    + 'se a peça está guardada, transfira ela para a loja antes (Estoque → Remessas) e venda da loja. '
    + 'Trocar de depósito na venda é só com o master.'
}
