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
  /** loja do depósito escolhido (depositos.loja_id) */
  depositoLojaId?: string | null
  /** loja ATIVA da sessão — a que o seletor do topo e o caixa estão usando */
  lojaAtivaId?: string | null
  nomeLojaAtiva?: string | null
}

export function erroDepositoDaVenda(e: DepositoDaVenda): string | null {
  if (!e.depositoId) return 'Depósito não selecionado'
  // DEPÓSITO DE OUTRA LOJA (09/12/2026): o PDV tinha a própria loja na tela, mas a
  // venda usava o depósito escolhido — e o servidor tirava a loja do depósito. Quem
  // estava em Teresópolis vendia do estoque de Petrópolis: a peça baixava na loja
  // errada, o caixa saía no caixa da outra loja e a conferência de estoque não fechava.
  // A loja da venda é a loja ATIVA; outra loja só entra por remessa (Estoque →
  // Remessas). Vale para todos, inclusive o master: escolher depósito é escolher
  // LOJA/ESTOQUE da mesma loja, não trocar de loja dentro da venda.
  if (e.depositoLojaId && e.lojaAtivaId && e.depositoLojaId !== e.lojaAtivaId) {
    const loja = e.nomeLojaAtiva ? `da loja ${e.nomeLojaAtiva}` : 'de outra loja'
    const dep = e.nomeDeposito ? `"${e.nomeDeposito}"` : 'o depósito escolhido'
    return `Esta venda é ${loja}, mas ${dep} é de outra loja. A venda sai do estoque da loja em que você está: `
      + 'troque de loja no seletor do topo (🏬) e venda de novo. Se a peça está na outra loja, mande por '
      + 'Estoque → Remessas antes de vender.'
  }
  if (e.isMaster) return null
  // Loja sem depósito padrão configurado: não há como comparar, então não trava.
  if (!e.depositoPadraoLoja || e.depositoId === e.depositoPadraoLoja) return null

  const escolhido = e.nomeDeposito ? `"${e.nomeDeposito}"` : 'outro depósito'
  const certo = e.nomeDepositoPadrao ? `"${e.nomeDepositoPadrao}"` : 'o depósito da loja'
  return `Esta venda está saindo de ${escolhido}, que é depósito de guarda. Venda de balcão sai de ${certo}: `
    + 'se a peça está guardada, transfira ela para a loja antes (Estoque → Remessas) e venda da loja. '
    + 'Trocar de depósito na venda é só com o master.'
}
