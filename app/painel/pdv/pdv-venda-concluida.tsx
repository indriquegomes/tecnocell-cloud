'use client'

// Tela de "Venda Concluída" do PDV — o cupom que a atendente mostra ao cliente.
// Extraída de PDVClient.tsx em 29/11/2026. É só apresentação: recebe o retrato da
// venda por props e devolve clique por callback, por isso sai do arquivo grande
// sem risco de mexer em cálculo de dinheiro.

import { useState } from 'react'
import { formatBRL } from '@/lib/utils'
import type { VinculoPedidoApp } from './pdv-tipos'

/** Retrato da venda fechada, guardado em memória para montar cupom/WhatsApp. */
export interface VendaSnapshot {
  pedidoApp?: VinculoPedidoApp | null
  numero: number | null
  itens: { codigo: string | null; nome: string; quantidade: number; preco_unitario: number }[]
  pagamentos: { forma_nome: string; valor: number; taxa: number; parcelas: number; status: string }[]
  cliente: string | null
  clienteTelefone: string | null
  clienteEndereco: string | null
  /** aviso que sai impresso no cupom (o cliente vê) */
  avisoNota?: string | null
  entrega?: string | null
  rota?: string | null
  tipo?: 'retirada' | 'entrega'
  vendedor: string | null
  deposito: string
  loja: string | null
  lojaRazao: string | null
  lojaCnpj: string | null
  lojaIE: string | null
  lojaEndereco: string | null
  lojaTelefone: string | null
  lojaLogo: string | null
  lojaTermos: string | null
  desconto: number
  horario: string
  receberNaEntrega?: boolean
}

function CopiarWhatsAppBtn({ texto }: { texto: string }) {
  const [copiado, setCopiado] = useState(false)
  return (
    <button
      onClick={async () => {
        await navigator.clipboard.writeText(texto)
        setCopiado(true)
        setTimeout(() => setCopiado(false), 2500)
      }}
      className="flex-1 rounded-xl border border-green-300 bg-green-50 px-4 py-2.5 text-sm font-medium text-green-700 hover:bg-green-100 transition"
    >
      {copiado ? '✅ Copiado!' : '💬 Copiar p/ WhatsApp'}
    </button>
  )
}

export function VendaConcluida({ id, snapshot, total, textoWhatsApp, onImprimir, onNovaVenda }: {
  id: string
  snapshot: VendaSnapshot | null
  total: number
  textoWhatsApp: string
  onImprimir: () => void
  onNovaVenda: () => void
}) {
  const snap = snapshot
  return (
    <div className="flex flex-col items-center justify-center py-10">
      <div className="w-full max-w-sm bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
        {/* Cabeçalho */}
        <div className="bg-green-50 border-b border-green-100 px-6 py-5 text-center">
          <div className="text-4xl mb-2">✓</div>
          <h3 className="text-xl font-bold text-gray-900">Venda Concluída!</h3>
          <p className="text-sm text-gray-500 mt-1">
            Venda #{snap?.numero != null ? snap.numero : id.slice(0, 8).toUpperCase()}
          </p>
        </div>
        {/* Corpo do cupom */}
        {snap && (
          <div className="px-6 py-4 font-mono text-sm space-y-1">
            <div className="flex justify-between text-xs text-gray-400 mb-2">
              <span>{snap.loja ?? snap.deposito}{snap.lojaCnpj ? ` · CNPJ ${snap.lojaCnpj}` : ''}</span>
              <span>{snap.horario}</span>
            </div>
            {snap.vendedor && (
              <p className="text-xs text-gray-600">Vendedor(a): <strong>{snap.vendedor}</strong></p>
            )}
            {snap.cliente && (
              <p className="text-xs text-gray-600 mb-2">Cliente: <strong>{snap.cliente}</strong></p>
            )}
            <div className="border-t border-dashed border-gray-300 pt-2 space-y-1">
              {snap.itens.map((item, idx) => (
                <div key={idx} className="flex justify-between text-xs">
                  <span className="truncate max-w-[180px]">{item.quantidade}x {item.nome}</span>
                  <span className="ml-2 shrink-0">{formatBRL(item.quantidade * item.preco_unitario)}</span>
                </div>
              ))}
            </div>
            <div className="border-t border-dashed border-gray-300 pt-2 space-y-1">
              {snap.desconto > 0 && (
                <div className="flex justify-between text-xs text-red-500">
                  <span>Desconto</span>
                  <span>-{formatBRL(snap.desconto)}</span>
                </div>
              )}
              <div className="flex justify-between font-bold text-base">
                <span>TOTAL</span>
                <span className="text-green-600">{formatBRL(total)}</span>
              </div>
            </div>
            <div className="border-t border-dashed border-gray-300 pt-2 space-y-1">
              {snap.pagamentos.map((p, idx) => (
                <div key={idx}>
                  <div className="flex justify-between text-xs">
                    <span>{p.forma_nome}{p.parcelas > 1 ? ` ${p.parcelas}x` : ''}{p.status === 'pendente' ? ' (FIADO)' : ''}</span>
                    <span>{formatBRL(p.valor + p.taxa)}</span>
                  </div>
                  {p.taxa > 0 && (
                    <div className="flex justify-between text-[10px] text-gray-400 pl-2">
                      <span>taxa</span><span>{formatBRL(p.taxa)}</span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
        {/* Ações */}
        <div className="px-6 pb-6 flex flex-col gap-2">
          <div className="flex gap-2">
            <button
              onClick={onImprimir}
              className="flex-1 rounded-xl border border-gray-300 px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 transition"
            >
              🖨️ Imprimir
            </button>
            <CopiarWhatsAppBtn texto={textoWhatsApp} />
          </div>
          <button
            onClick={onNovaVenda}
            className="w-full rounded-xl bg-blue-600 px-8 py-3 font-semibold text-white hover:bg-blue-700 transition"
          >
            Nova Venda
          </button>
        </div>
      </div>
    </div>
  )
}
