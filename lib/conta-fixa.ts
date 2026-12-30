// CONTA FIXA — o pagamento que vence TODO MÊS (aluguel, luz, internet, contabilidade,
// imposto, tarifa, pró-labore). Não é dívida parcelada: não tem número de parcela e
// não "termina" em tantas vezes — vale enquanto a loja existir.
//
// O pagamento recorrente nasceu só para salário (semana de dd/mm, categoria 'Salários').
// Daqui sai a classificação da conta fixa, tanto para o lembrete quanto para o
// lançamento que ele gera no Financeiro. Puro de propósito: roda no teste sem banco.

export type ContaFixa = {
  /** categoria do Financeiro onde o pagamento cai */
  categoria: string
  /** true = conta fixa (competência é o MÊS); false = salário (competência é a semana) */
  fixa: boolean
}

/**
 * Descobre se o lembrete é conta fixa e de que categoria, pelo próprio título
 * ("Aluguel — loja Petrópolis", "Energia/Luz — Enel"). Sem palavra conhecida no
 * título, é salário: é o que sempre foi, e o comportamento antigo não muda.
 */
export function contaFixaDoTitulo(titulo: string): ContaFixa {
  const t = (titulo ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  if (/aluguel/.test(t)) return { categoria: 'Aluguel', fixa: true }
  if (/energia|\bluz\b/.test(t)) return { categoria: 'Energia/Luz', fixa: true }
  // Recarga de celular da loja entra em "Outras despesas", que é onde ela sempre foi
  // lançada à mão; a regra de internet/telefone vem depois e pegaria o "celular" do
  // título, mandando a recarga para uma categoria que nem existe no catálogo.
  if (/recarga|credito de celular/.test(t)) return { categoria: 'Outras despesas', fixa: true }
  if (/internet|telefone|celular|wifi/.test(t)) return { categoria: 'Internet/Telefone', fixa: true }
  if (/contabil|contador/.test(t)) return { categoria: 'Contabilidade', fixa: true }
  // Advogado é conta fixa da categoria Jurídico (honorários mensais). Sem esta linha
  // o título do escritório caía no padrão do salário e o lançamento nascia em Salários.
  if (/advog|honorari|juridic/.test(t)) return { categoria: 'Jurídico', fixa: true }
  if (/imposto|\bdas\b|simples|receita/.test(t)) return { categoria: 'Impostos', fixa: true }
  if (/tarifa/.test(t)) return { categoria: 'Tarifas bancárias', fixa: true }
  if (/pro.?labore/.test(t)) return { categoria: 'Pró-labore', fixa: true }
  return { categoria: 'Salários', fixa: false }
}

const MESES = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
]

/** Competência em texto: conta fixa é mês/ano ("dezembro/2026"); salário é semana. */
export function competenciaDoPagamento(data: string, fixa: boolean): string {
  const ddmm = data.slice(8, 10) + '/' + data.slice(5, 7)
  if (!fixa) return 'semana de ' + ddmm
  const mes = MESES[Number(data.slice(5, 7)) - 1] ?? data.slice(5, 7)
  return `${mes}/${data.slice(0, 4)}`
}

/** Descrição do lançamento que o pagamento recorrente gera no Financeiro. */
export function descricaoDoPagamento(tituloLimpo: string, data: string, conta: ContaFixa): string {
  const competencia = competenciaDoPagamento(data, conta.fixa)
  return conta.fixa
    ? `${conta.categoria} — ${tituloLimpo} — ${competencia}`
    : 'Salário — ' + tituloLimpo + ' — ' + competencia
}
