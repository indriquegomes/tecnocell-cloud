'use client'

// Modal "Desconto 2ª peça (garantia)" do PDV. O carimbo perdido da peça vira
// registro por cliente: aqui confere a regra e aplica o desconto na linha.
// Extraído do PDVClient em 29/11/2026 — só apresentação, a conferência é do pai.

import { formatBRL } from '@/lib/utils'
import type { ItemCarrinho, Pessoa } from './pdv-tipos'

export function ModalDescontoSegundaPeca({ item, cliente, quebrada, setQuebrada, pct, setPct, senha, setSenha, erro, conferindo, aplicar, onFechar }: {
  item: ItemCarrinho
  cliente: Pessoa | undefined
  quebrada: boolean
  setQuebrada: (v: boolean) => void
  pct: string
  setPct: (v: string) => void
  senha: string
  setSenha: (v: string) => void
  erro: string | null
  conferindo: boolean
  aplicar: () => void
  onFechar: () => void
}) {
  return (
    <div className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onFechar() }}>
      <div className="w-full max-w-md rounded-2xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-gray-100 px-5 py-3">
          <h3 className="text-base font-bold text-gray-900">🎁 Desconto 2ª peça (garantia)</h3>
          <button type="button" onClick={onFechar} className="text-gray-400 hover:text-gray-600 text-lg leading-none">✕</button>
        </div>
        <div className="px-5 py-4 space-y-3 text-sm">
          <div className="rounded-xl border border-gray-200 bg-gray-50 px-3 py-2">
            <p className="font-medium text-gray-800">{item.nome}</p>
            <p className="text-xs text-gray-500">
              {formatBRL(item.preco_unitario)} × {item.quantidade} · cliente:{' '}
              {cliente?.nome ?? <span className="font-semibold text-red-600">nenhum — selecione o cliente na venda</span>}
            </p>
          </div>
          <label className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 cursor-pointer">
            <input type="checkbox" checked={quebrada} onChange={(e) => setQuebrada(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-amber-300 text-amber-600 focus:ring-amber-500" />
            <span className="text-xs text-amber-800">O cliente trouxe a tela quebrada comprada <b>dentro da garantia (3 meses)</b>.</span>
          </label>
          <div className="flex items-center justify-between gap-2">
            <span className="text-gray-600">Desconto na 2ª peça</span>
            <div className="flex items-center gap-1.5">
              <input type="number" min="1" max="100" step="0.01" value={pct}
                onChange={(e) => setPct(e.target.value)}
                className="w-20 rounded-lg border border-gray-200 px-2 py-1 text-right text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
              <span className="text-gray-500">%</span>
              <button type="button" onClick={() => setPct('40')}
                className="rounded-lg border border-orange-200 bg-orange-50 px-2 py-1 text-xs font-semibold text-orange-700 hover:bg-orange-100 transition">40%</button>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-500">Senha do gerente (só se o cliente já usou ou acima de 40%)</label>
            <input type="password" autoComplete="off" value={senha}
              onChange={(e) => setSenha(e.target.value)} placeholder="senha"
              className="w-full rounded-lg border border-gray-200 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
          </div>
          {erro && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">{erro}</p>}
        </div>
        <div className="flex gap-2 border-t border-gray-100 px-5 py-3">
          <button type="button" onClick={onFechar}
            className="rounded-xl border border-gray-200 px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50 transition">Cancelar</button>
          <button type="button" onClick={aplicar} disabled={conferindo}
            className="flex-1 rounded-xl bg-amber-600 px-4 py-2 text-sm font-bold text-white hover:bg-amber-700 transition disabled:opacity-50">
            {conferindo ? 'Conferindo…' : 'Aplicar desconto'}
          </button>
        </div>
      </div>
    </div>
  )
}
