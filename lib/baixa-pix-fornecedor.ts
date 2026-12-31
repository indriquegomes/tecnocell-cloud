import { formatBRL } from '@/lib/utils'

// TRAVA DA BAIXA REPETIDA DO "PIX DO DIA".
//
// Em 30/12/2026, no caixa de Teresópolis, o botão "Dar baixa" do PIX do cliente ao
// fornecedor foi clicado duas vezes em 7 segundos para o ZL (R$ 447,00, os mesmos 2
// comprovantes). A ação só conferia se o valor cabia na dívida em aberto — a dívida
// cabia das duas vezes — então a nota encolheu R$ 447,00 além do que o dia tinha de
// PIX, e o fechamento gravou "abatido 1.494,00" contra "resolvido 447,00".
//
// A régua agora é a mesma do fechamento: o que o PIX do dia resolveu (comprovantes do
// grupo) menos o que já foi abatido NESTA sessão de caixa é o que ainda pode ser
// baixado. Passou desse restante, não baixa.
//
// Puro de propósito: roda no teste sem banco.

export function erroBaixaPixRepetida(input: {
  valor: number
  /** PIX do dia resolvido para este fornecedor nesta sessão (comprovantes somados) */
  resolvido: number
  /** já abatido na dívida deste fornecedor nesta sessão, forma PIX do cliente */
  jaAbatido: number
  nomeFornecedor: string
}): string | null {
  const valor = Math.round(Number(input.valor ?? 0) * 100) / 100
  const resolvido = Math.round(Number(input.resolvido ?? 0) * 100) / 100
  const jaAbatido = Math.round(Number(input.jaAbatido ?? 0) * 100) / 100
  if (!(valor > 0.005)) return null
  // Sem PIX do dia resolvido para este fornecedor, não há o que comparar: a dívida
  // em aberto continua sendo o limite (comportamento antigo).
  if (!(resolvido > 0.005)) return null
  const restante = Math.round((resolvido - jaAbatido) * 100) / 100
  const nome = input.nomeFornecedor || 'este fornecedor'
  if (restante <= 0.005) {
    return `O PIX do dia para ${nome} (${formatBRL(resolvido)}) já teve baixa completa nesta sessão. `
      + 'Não precisa dar baixa de novo — o que já foi abatido não baixa outra vez.'
  }
  if (valor > restante + 0.005) {
    return `O PIX do dia para ${nome} ainda tem ${formatBRL(restante)} sem baixa `
      + `(resolvido ${formatBRL(resolvido)}, já abatido ${formatBRL(jaAbatido)}). Baixe no máximo ${formatBRL(restante)}.`
  }
  return null
}
