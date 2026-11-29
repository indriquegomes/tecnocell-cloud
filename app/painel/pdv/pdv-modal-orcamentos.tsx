'use client'

// Modal "Buscar Orçamentos e Pedidos" do PDV (F7). Extraído do PDVClient em
// 29/11/2026. Só apresentação: a lista filtrada e o carregamento vêm por props.

import { formatBRL } from '@/lib/utils'
import type { PedidoResumo } from './actions'

export function ModalBuscarOrcamentos({ buscaOrcamento, setBuscaOrcamento, carregandoOrcamentos, orcamentos, orcamentosFiltrados, carregarOrcamento, onFechar }: {
  buscaOrcamento: string
  setBuscaOrcamento: (v: string) => void
  carregandoOrcamentos: boolean
  orcamentos: PedidoResumo[]
  orcamentosFiltrados: PedidoResumo[]
  carregarOrcamento: (o: PedidoResumo) => void
  onFechar: () => void
}) {
  return (
    <div className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="flex max-h-[80vh] w-full max-w-2xl flex-col rounded-2xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-gray-100 px-6 py-4">
          <h3 className="text-lg font-bold text-gray-900">Buscar Orçamentos e Pedidos</h3>
          <button type="button" onClick={onFechar}
            className="text-gray-400 hover:text-gray-600 text-sm">✕</button>
        </div>

        <div className="border-b border-gray-100 px-6 py-3">
          <input
            value={buscaOrcamento}
            onChange={(e) => setBuscaOrcamento(e.target.value)}
            placeholder="Filtrar por código ou cliente..."
            autoFocus
            className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4">
          {carregandoOrcamentos ? (
            <p className="py-10 text-center text-sm text-gray-400">Carregando...</p>
          ) : orcamentosFiltrados.length === 0 ? (
            <p className="py-10 text-center text-sm text-gray-400">
              {orcamentos.length === 0 ? 'Nenhum orçamento ou pedido em aberto.' : 'Nenhum resultado.'}
            </p>
          ) : (
            <div className="space-y-2">
              {orcamentosFiltrados.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => carregarOrcamento(o)}
                  className="w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-left hover:border-blue-300 hover:bg-blue-50 transition"
                >
                  <div className="flex items-center justify-between mb-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-gray-500">{o.id.slice(0, 8).toUpperCase()}</span>
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                        o.tipo === 'orcamento' ? 'bg-yellow-100 text-yellow-700' : 'bg-blue-100 text-blue-700'
                      }`}>
                        {o.tipo === 'orcamento' ? 'Orçamento' : 'Pedido'}
                      </span>
                      <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-500">{o.status}</span>
                    </div>
                    <span className="font-bold text-green-600 text-sm">{formatBRL(o.total)}</span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-gray-500">
                    <span>👤 {o.pessoa_nome ?? 'Cliente Final'}</span>
                    <span>{new Date(o.created_at).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}</span>
                  </div>
                  {o.itens.length > 0 && (
                    <p className="mt-1.5 text-xs text-gray-400 truncate">
                      {o.itens.map((i) => `${i.quantidade}x ${i.nome}`).join(' · ')}
                    </p>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="border-t border-gray-100 px-6 py-3 text-right">
          <button type="button" onClick={onFechar}
            className="rounded-xl border border-gray-200 px-5 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50 transition">
            Fechar
          </button>
        </div>
      </div>
    </div>
  )
}
