'use client'

// Modal "Detalhe da Venda" (2ª via) do PDV. Extraído do PDVClient em 29/11/2026.
// Só apresentação: o detalhe vem carregado do pai; a impressão volta por callback.

import { formatBRL } from '@/lib/utils'
import type { DetalheVenda } from './actions'

export function ModalDetalheVenda({ detalhe, carregando, reimprimindo, onReimprimir, onFechar }: {
  detalhe: DetalheVenda | null
  carregando: boolean
  reimprimindo: boolean
  onReimprimir: (id: string) => void
  onFechar: () => void
}) {
  return (
    <div className="animate-fade-in fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
      <div className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-gray-100 px-6 py-4">
          <h3 className="text-lg font-bold text-gray-900">
            {detalhe ? `Venda ${detalhe.numero ? `#${detalhe.numero}` : ''}` : 'Carregando...'}
          </h3>
          <button type="button" onClick={onFechar} className="text-gray-400 hover:text-gray-600">✕</button>
        </div>

        {carregando && <p className="py-16 text-center text-sm text-gray-400">Carregando...</p>}

        {detalhe && (
          <div className="flex-1 overflow-y-auto px-6 py-4 space-y-5">
            {/* Cabeçalho */}
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <p className="text-xs text-gray-500 uppercase tracking-wide">Data / Hora</p>
                <p className="font-semibold text-gray-900">
                  {new Date(detalhe.created_at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })}
                </p>
              </div>
              <div>
                <p className="text-xs text-gray-500 uppercase tracking-wide">Vendedor</p>
                <p className="font-semibold text-gray-900">{detalhe.vendedor_nome ?? '—'}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500 uppercase tracking-wide">Depósito</p>
                <p className="font-semibold text-gray-900">{detalhe.deposito_nome ?? '—'}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500 uppercase tracking-wide">Forma de Pagamento</p>
                <p className="font-semibold text-gray-900">{detalhe.forma_pagamento_nome ?? '—'}</p>
              </div>
            </div>

            {/* Produtos */}
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Itens</p>
              <div className="divide-y divide-gray-100 rounded-xl border border-gray-200">
                {detalhe.itens.length === 0 ? (
                  <p className="py-4 text-center text-sm text-gray-400">Sem itens</p>
                ) : detalhe.itens.map((it, i) => (
                  <div key={i} className="flex items-center justify-between px-4 py-3">
                    <div>
                      <p className="text-sm font-medium text-gray-900">{it.nome}</p>
                      <p className="text-xs text-gray-500">{it.quantidade}x · {formatBRL(it.preco_unitario)} cada</p>
                    </div>
                    <p className="text-sm font-bold text-gray-900">{formatBRL(it.total_item)}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Totais */}
            <div className="rounded-xl border border-gray-200 divide-y divide-gray-100">
              {detalhe.desconto > 0 && (
                <div className="flex justify-between px-4 py-2 text-sm">
                  <span className="text-gray-500">Desconto</span>
                  <span className="text-red-600">- {formatBRL(detalhe.desconto)}</span>
                </div>
              )}
              <div className="flex justify-between px-4 py-3 text-sm font-bold">
                <span>Total</span>
                <span className="text-green-700">{formatBRL(detalhe.total)}</span>
              </div>
            </div>

            {detalhe.observacoes && (
              <div>
                <p className="text-xs text-gray-500 uppercase tracking-wide mb-1">Observações</p>
                <p className="text-sm text-gray-700 italic">{detalhe.observacoes}</p>
              </div>
            )}
            <button type="button" onClick={() => onReimprimir(detalhe.id)} disabled={reimprimindo}
              className="w-full rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm font-semibold text-blue-700 hover:bg-blue-100 transition disabled:opacity-60">
              {reimprimindo ? 'Gerando…' : '🖨️ Imprimir 2ª via'}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
