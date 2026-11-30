// Tipo da forma de pagamento — é o TIPO que define o comportamento no PDV
// (troco, pendência/fiado, máquina/parcela), NÃO o nome. Renomear é seguro.

export const TIPOS_PAGAMENTO = [
  { key: 'dinheiro',       label: 'Dinheiro',              desc: 'Dá troco' },
  { key: 'pix',            label: 'PIX',                   desc: 'À vista, sem taxa' },
  { key: 'cartao_credito', label: 'Cartão de Crédito',     desc: 'Máquina + parcelas + taxa' },
  { key: 'cartao_debito',  label: 'Cartão de Débito',      desc: 'Máquina + taxa' },
  { key: 'fiado',          label: 'Crédito Loja (A Receber)', desc: 'Vira pendência a receber' },
  { key: 'vale_credito',   label: 'Vale Crédito',          desc: 'Abate do saldo do cliente' },
  { key: 'compensacao',    label: 'Compensação',            desc: 'Dívidas que se anulam — não mexe em banco nem gaveta' },
  { key: 'outro',          label: 'Outro',                 desc: 'Sem regra especial' },
] as const

export type TipoPagamento = typeof TIPOS_PAGAMENTO[number]['key']

export function formaFoiEscolhida(forma: string | null | undefined): boolean {
  return !!forma?.trim()
}

// COMPENSAÇÃO — dívidas que se anulam (o crédito de um entregador abatendo a nota de
// um cliente, por exemplo). Não é PIX nem dinheiro: nada entra na conta e nada passa
// pela gaveta.
//
// Sem esta forma, TODA baixa obriga um movimento, e o resultado é dinheiro fantasma:
// em 30/11/2026 uma compensação de R$ 130,00 baixada como PIX deixou o PIX do dia
// "sobrado" em 130 na tela do caixa e o PagBank 130 abaixo do extrato (a saída para o
// entregador tinha conta e a entrada da nota não tinha).
//
// Compara pelo NOME, sem acento e sem caixa, porque a forma também pode ser digitada à
// mão no campo de texto livre do botão "Pago".
export function ehCompensacao(forma: string | null | undefined): boolean {
  const t = String(forma ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z ]+/g, ' ')
    .trim().toLowerCase()
  return t.startsWith('compensa')
}

export function labelTipoPagamento(tipo: string | null): string {
  return TIPOS_PAGAMENTO.find((t) => t.key === tipo)?.label ?? '—'
}

export function tipoUsaMaquina(tipo: string | null): boolean {
  return tipo === 'cartao_credito' || tipo === 'cartao_debito'
}

// Quando o dinheiro entra de verdade. Alimenta a previsão de recebimento.
export const PRAZOS_RECEBIMENTO = [
  { key: 'a_vista',     label: 'Na hora',            dias: 0 },
  { key: 'd1',          label: '1 dia útil',         dias: 1 },
  { key: 'd2',          label: '2 dias',             dias: 2 },
  { key: 'd7',          label: '7 dias',             dias: 7 },
  { key: 'd15',         label: '15 dias',            dias: 15 },
  { key: 'd30',         label: '30 dias',            dias: 30 },
  { key: 'por_parcela', label: 'Conforme parcelas',  dias: null },
] as const

export function labelPrazo(prazo: string | null): string {
  return PRAZOS_RECEBIMENTO.find((p) => p.key === prazo)?.label ?? 'Na hora'
}
