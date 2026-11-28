import Link from 'next/link'
import { ABAS_FINANCEIRO, type AbaFinanceiro } from '@/lib/abas-financeiro'

// Nav de abas do hub Financeiro. Mesma barra em /painel/financeiro e /painel/contas.
// `active` vem de cada página (server-friendly).
// A Receber e A Pagar são abas SEPARADAS (pedido do dono: não misturar) e mostram
// só o que FALTA pagar/receber — os dados (links e regra) moram em
// lib/abas-financeiro.ts, porque o teste da regra roda sem JSX.
export function FinanceiroTabs({ active }: { active: AbaFinanceiro['key'] }) {
  return (
    <div className="flex flex-wrap gap-1 rounded-xl border border-gray-200 bg-white p-1.5 shadow-sm">
      {ABAS_FINANCEIRO.map((t) => (
        <Link key={t.key} href={t.href} title={t.fora ? 'Abre a tela Contas' : undefined}
          className={`min-w-[110px] flex-1 rounded-lg px-3 py-2.5 text-center text-sm font-semibold transition ${active === t.key ? 'bg-[#1B6CA8] text-white shadow-sm' : 'text-gray-500 hover:bg-gray-50'}`}>
          {t.label}
        </Link>
      ))}
    </div>
  )
}
