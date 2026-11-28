// ABAS DO FINANCEIRO — dados puros (sem JSX) para a tela e para o teste.
//
// O NOME da aba é uma regra: "A Pagar" = o que FALTA pagar. Por isso as duas abas
// levam `status=pendente` no link — sem isso a lista mostrava também o já pago e a
// opção perdia o sentido (28/11/2026). O histórico (pago/cancelado) fica em "Todos"
// ou no filtro fino de Status.

export type AbaFinanceiro = {
  key: 'saldos' | 'lancamentos' | 'receber' | 'pagar' | 'contas' | 'comissao'
  label: string
  href: string
  /** abre outra tela (Contas/Comissão) — o rótulo avisa com a seta */
  fora?: boolean
}

const STATUS_ABERTA = 'status=pendente'

export const ABAS_FINANCEIRO: AbaFinanceiro[] = [
  { key: 'saldos', label: '💰 Saldos ↗', href: '/painel/contas?aba=saldos', fora: true },
  { key: 'lancamentos', label: '📋 Todos', href: '/painel/financeiro' },
  { key: 'receber', label: '🟢 A Receber', href: `/painel/financeiro?tipo=receber&${STATUS_ABERTA}` },
  { key: 'pagar', label: '🔴 A Pagar', href: `/painel/financeiro?tipo=pagar&${STATUS_ABERTA}` },
  { key: 'contas', label: '⚙️ Contas ↗', href: '/painel/contas?aba=contas', fora: true },
  { key: 'comissao', label: '💸 Comissão ↗', href: '/painel/financeiro/comissao', fora: true },
]
