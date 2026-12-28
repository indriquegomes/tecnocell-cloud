// PAGAMENTO DUPLICADO — o mesmo pagamento lançado duas vezes no mesmo dia.
//
// Aconteceu em 26/12/2026: dois operadores lançaram o MESMO lote de comprovantes da
// H2O (R$ 854,00) e da INOVA (R$ 32,00), 4 e 7 minutos um do outro. Cada linha pagou
// a dívida da nota de novo e virou crédito/dívida abatida em dobro, R$ 886,00 a mais
// em despesa de mercadoria no dia.
//
// A trava é um porteiro: acha a linha gêmea (mesmo fornecedor, mesmo valor, mesmo dia,
// categoria de mercadoria) e devolve para a tela pedir confirmação. Não bloqueia: dois
// pagamentos iguais de verdade no mesmo dia existem, então quem confirma é a pessoa.
//
// Puro de propósito: roda no teste sem banco.

export type PagamentoExistente = {
  id: string
  valor: number | null
  valor_pago?: number | null
  status: string | null
  categoria: string | null
  pessoa_nome: string | null
  pessoa_id?: string | null
  data_pagamento?: string | null
  created_at?: string | null
}

const semAcento = (s: string | null | undefined) =>
  (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/\s+/g, ' ')

const diaDe = (p: PagamentoExistente): string | null => {
  const d = p.data_pagamento ?? p.created_at ?? null
  return d ? String(d).slice(0, 10) : null
}

/**
 * Devolve a linha gêmea do pagamento que está sendo criado, ou null.
 * `dia` é a data do pagamento em texto YYYY-MM-DD (hoje, quando nasce quitado).
 */
export function acharPagamentoDuplicado(input: {
  valor: number
  categoria: string | null
  pessoaNome: string | null
  pessoaId?: string | null
  dia: string
  existentes: PagamentoExistente[]
}): PagamentoExistente | null {
  const valor = Math.round(Number(input.valor ?? 0) * 100) / 100
  if (!(valor > 0)) return null
  const alvoNome = semAcento(input.pessoaNome)
  const alvoId = input.pessoaId ?? null
  for (const e of input.existentes) {
    if (e.status !== 'pago') continue
    const v = Math.round(Number(e.valor ?? 0) * 100) / 100
    if (Math.abs(v - valor) > 0.005) continue
    if (diaDe(e) !== input.dia) continue
    if (semAcento(e.categoria) !== semAcento(input.categoria)) continue
    const mesmoFornecedor = (alvoId && e.pessoa_id && alvoId === e.pessoa_id)
      || semAcento(e.pessoa_nome) === alvoNome
    if (!mesmoFornecedor) continue
    return e
  }
  return null
}

/** Texto para a tela: o que já existe e o que fazer para assumir o risco. */
export function textoDuplicidade(p: PagamentoExistente, valor: number): string {
  const nome = p.pessoa_nome ?? 'mesmo fornecedor'
  const val = valor.toFixed(2).replace('.', ',')
  return `Já existe um pagamento de R$ ${val} para ${nome} hoje (R$ ${Number(p.valor ?? 0).toFixed(2).replace('.', ',')}, linha ${p.id.slice(0, 8)}). `
    + 'Se for o mesmo pagamento lançado duas vezes, cancele o lançamento em vez de criar outro. '
    + 'Se são dois pagamentos iguais de verdade, marque a caixinha "São dois pagamentos iguais, confirmo" e salve de novo.'
}
