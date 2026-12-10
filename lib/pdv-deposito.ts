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

export type DepositoDeOutraLoja = {
  depositoLojaId?: string | null
  lojaAtivaId?: string | null
  nomeDeposito?: string | null
  nomeLojaAtiva?: string | null
}

/**
 * Trava de LOJA, compartilhada por toda tela que mexe em estoque/caixa.
 *
 * A loja da operação é a loja ATIVA (seletor do topo). Depósito de outra loja só entra
 * por Remessa/Transferência. Sem loja ativa provada, não trava (fail-open).
 */
export function erroDepositoDeOutraLoja(e: DepositoDeOutraLoja): string | null {
  if (!e.depositoLojaId || !e.lojaAtivaId || e.depositoLojaId === e.lojaAtivaId) return null
  const loja = e.nomeLojaAtiva ? `da loja ${e.nomeLojaAtiva}` : 'de outra loja'
  const dep = e.nomeDeposito ? `"${e.nomeDeposito}"` : 'o depósito escolhido'
  return `Esta operação é ${loja}, mas ${dep} é de outra loja. O estoque mexe só na loja em que você está: `
    + 'troque de loja no seletor do topo (🏬) e faça de novo. Se a peça está na outra loja, mande por '
    + 'Estoque → Remessas antes.'
}

export function erroDepositoDaVenda(e: DepositoDaVenda): string | null {
  if (!e.depositoId) return 'Depósito não selecionado'
  // DEPÓSITO DE OUTRA LOJA (09/12/2026): o PDV tinha a própria loja na tela, mas a
  // venda usava o depósito escolhido — e o servidor tirava a loja do depósito. Quem
  // estava em Teresópolis vendia do estoque de Petrópolis: a peça baixava na loja
  // errada, o caixa saía no caixa da outra loja e a conferência de estoque não fechava.
  // Vale para todos, inclusive o master: escolher depósito é escolher LOJA/ESTOQUE da
  // mesma loja, não trocar de loja dentro da venda.
  const outraLoja = erroDepositoDeOutraLoja({
    depositoLojaId: e.depositoLojaId,
    lojaAtivaId: e.lojaAtivaId,
    nomeDeposito: e.nomeDeposito,
    nomeLojaAtiva: e.nomeLojaAtiva,
  })
  if (outraLoja) return outraLoja
  if (e.isMaster) return null
  // Loja sem depósito padrão configurado: não há como comparar, então não trava.
  if (!e.depositoPadraoLoja || e.depositoId === e.depositoPadraoLoja) return null

  const escolhido = e.nomeDeposito ? `"${e.nomeDeposito}"` : 'outro depósito'
  const certo = e.nomeDepositoPadrao ? `"${e.nomeDepositoPadrao}"` : 'o depósito da loja'
  return `Esta venda está saindo de ${escolhido}, que é depósito de guarda. Venda de balcão sai de ${certo}: `
    + 'se a peça está guardada, transfira ela para a loja antes (Estoque → Remessas) e venda da loja. '
    + 'Trocar de depósito na venda é só com o master.'
}
