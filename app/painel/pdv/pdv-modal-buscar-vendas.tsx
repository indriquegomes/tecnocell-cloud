'use client'

// Modal "Buscar Vendas" do PDV. Extraído de PDVClient.tsx em 29/11/2026.
// Só apresentação: a lista, o filtro e o clique vêm do PDVClient por props.

import { formatBRL } from '@/lib/utils'
import type { VendaResumo } from './actions'

export function ModalBuscarVendas({ buscaVenda, setBuscaVenda, carregandoVendas, vendasFiltradas, nomeCliente, nomeFormaPg, onVerVenda, onFechar }: {
  buscaVenda: string
  setBuscaVenda: (v: string) => void
  carregandoVendas: boolean
  vendasFiltradas: VendaResumo[]
  nomeCliente: (pessoaId: string | null) => string
  nomeFormaPg: (formaId: string | null) => string
  onVerVenda: (id: string) => void
  onFechar: () => void
}) {
  return (
    <div className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="flex max-h-[80vh] w-full max-w-2xl flex-col rounded-2xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-gray-100 px-6 py-4">
          <h3 className="text-lg font-bold text-gray-900">Buscar Vendas</h3>
          <button type="button" onClick={onFechar}
            className="text-gray-400 hover:text-gray-600 text-sm">✕</button>
        </div>

        <div className="border-b border-gray-100 px-6 py-3">
          <input
            value={buscaVenda}
            onChange={(e) => setBuscaVenda(e.target.value)}
            placeholder="Filtrar por número, código ou cliente..."
            className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4">
          {carregandoVendas ? (
            <p className="py-10 text-center text-sm text-gray-400">Carregando...</p>
          ) : vendasFiltradas.length === 0 ? (
            <p className="py-10 text-center text-sm text-gray-400">Nenhuma venda encontrada.</p>
          ) : (
            <table className="min-w-full divide-y divide-gray-100 text-sm">
              <thead>
                <tr className="text-left text-xs font-semibold uppercase text-gray-400">
                  <th className="pb-2 pr-3">Código</th>
                  <th className="pb-2 pr-3">Data</th>
                  <th className="pb-2 pr-3">Cliente</th>
                  <th className="pb-2 pr-3">Pagamento</th>
                  <th className="pb-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {vendasFiltradas.map((v) => (
                  <tr key={v.id} onClick={() => onVerVenda(v.id)} className="cursor-pointer hover:bg-blue-50/60 transition">
                    <td className="py-2.5 pr-3 font-mono text-xs text-gray-500">#{v.numero ?? v.id.slice(0, 8).toUpperCase()}{v.observacoes?.startsWith('Origem: Aplicativo · Pedido ') && <span className="ml-2 rounded bg-orange-100 px-1.5 py-0.5 font-sans text-orange-800">App</span>}</td>
                    <td className="py-2.5 pr-3 text-gray-600">
                      {new Date(v.created_at).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}{' '}
                      <span className="text-gray-400">{new Date(v.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })}</span>
                    </td>
                    <td className="py-2.5 pr-3 text-gray-800">{nomeCliente(v.pessoa_id)}</td>
                    <td className="py-2.5 pr-3 text-gray-600">{nomeFormaPg(v.forma_pagamento_id)}</td>
                    <td className="py-2.5 text-right font-semibold text-gray-900">{formatBRL(v.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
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
