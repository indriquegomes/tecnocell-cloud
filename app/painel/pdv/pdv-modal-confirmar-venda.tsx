'use client'

// Modal "Confira a venda" — a última tela antes de gravar. Extraído do PDVClient
// em 29/11/2026. Só apresentação: os números (total, troco, falta/sobra de
// pagamento) chegam prontos do pai; nada de dinheiro é calculado aqui.

import { formatBRL } from '@/lib/utils'
import { Spinner } from '@/components/Spinner'
import { iconeForma } from './pdv-helpers'
import type { ItemCarrinho, PagamentoItem } from './pdv-tipos'

export function ModalConfirmarVenda({ clienteNome, nomeDeposito, carrinho, precoFinalDoItem, descontoTipo, setDescontoTipo, comercialTravado, desconto, setDesconto, faltamPg, sobraPg, descontoNum, temPecaTop20, pagamentos, taxaDoItem, nomeDaForma, isCreditoForma, isFiadoForma, descontoManualItens, trocoPg, totalCobrado, temFiado, combinadoEntrega, setCombinadoEntrega, loading, onConfirmar, onVoltar }: {
  clienteNome: string
  nomeDeposito: string
  carrinho: ItemCarrinho[]
  precoFinalDoItem: (item: ItemCarrinho) => number
  descontoTipo: 'valor' | 'percent'
  setDescontoTipo: (v: 'valor' | 'percent') => void
  comercialTravado: boolean
  desconto: string
  setDesconto: (v: string) => void
  faltamPg: number
  sobraPg: number
  descontoNum: number
  temPecaTop20: boolean
  pagamentos: PagamentoItem[]
  taxaDoItem: (p: PagamentoItem) => number
  nomeDaForma: (id: string) => string
  isCreditoForma: (id: string) => boolean
  isFiadoForma: (id: string) => boolean
  descontoManualItens: number
  trocoPg: number
  totalCobrado: number
  temFiado: boolean
  combinadoEntrega: boolean
  setCombinadoEntrega: (v: boolean) => void
  loading: boolean
  onConfirmar: () => void
  onVoltar: () => void
}) {
  return (
    <div className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white shadow-xl">
        <div className="border-b border-gray-100 px-6 py-4">
          <h3 className="text-lg font-bold text-gray-900">Confira a venda</h3>
        </div>

        <div className="max-h-[60vh] overflow-y-auto px-6 py-4 space-y-4 text-sm">
          <div className="flex justify-between">
            <span className="text-gray-500">Cliente</span>
            <span className="font-medium text-gray-800">{clienteNome}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-gray-500">Loja</span>
            <span className="font-medium text-gray-800">{nomeDeposito}</span>
          </div>

          <div className="border-t border-gray-100 pt-3 space-y-1.5">
            {carrinho.map((item) => (
              <div key={item.produto_id} className="flex justify-between">
                <span className="text-gray-700">{item.quantidade}x {item.nome}</span>
                <span className="font-medium text-gray-800">{formatBRL(item.quantidade * precoFinalDoItem(item))}</span>
              </div>
            ))}
          </div>

          <div className="border-t border-gray-100 pt-3">
            <label className="mb-1 block text-xs font-medium text-gray-500">Desconto ao fechar</label>
            <div className="flex gap-2">
              <select value={descontoTipo} onChange={(e) => setDescontoTipo(e.target.value as 'valor' | 'percent')}
                className="rounded-lg border border-gray-200 bg-white px-2 py-2 text-sm">
                <option value="valor">R$</option>
                <option value="percent">%</option>
              </select>
              <input type="number" min="0" step="0.01" disabled={comercialTravado}
                value={desconto}
                onChange={(e) => setDesconto(e.target.value)} placeholder="0,00"
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-right focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            {faltamPg > 0.01 && <p className="mt-1 text-xs font-medium text-red-600">Ajuste pagamentos: faltam {formatBRL(faltamPg)}.</p>}
            {sobraPg > 0.01 && <p className="mt-1 text-xs font-medium text-red-600">Ajuste pagamentos: sobra {formatBRL(sobraPg)}.</p>}
            {descontoNum > 0 && temPecaTop20 && (
              <p className="mt-1 rounded-lg border border-red-200 bg-red-50 px-2 py-1.5 text-xs font-semibold text-red-700">
                ⚠ Tem peça TOP 20 na venda — ela não entra em desconto. Confirme com a gerência.
              </p>
            )}
          </div>

          <div className="border-t border-gray-100 pt-3 space-y-1.5">
            {/* Só as linhas que vão MESMO virar pagamento. Quando o vale cobre a venda
                inteira sobra uma linha sem forma e com R$ 0,00 — mostrá-la faria a
                soma não bater. O vale aparece aqui como qualquer outra forma. */}
            {pagamentos.filter((p) => p.forma_id && (parseFloat(p.valor) || 0) > 0).map((p) => {
              const taxa = taxaDoItem(p)
              const val = parseFloat(p.valor) || 0
              return (
                <div key={p.uid} className="flex justify-between">
                  <span className="text-gray-500">
                    {iconeForma(nomeDaForma(p.forma_id))} {nomeDaForma(p.forma_id)}
                    {isCreditoForma(p.forma_id) && p.maquina && p.parcelas > 1 && (
                      <span className="ml-1 text-xs">· {p.parcelas}x</span>
                    )}
                    {isFiadoForma(p.forma_id) && (
                      <span className="ml-1 text-xs text-orange-600">· A Receber</span>
                    )}
                  </span>
                  <span className="font-medium text-gray-800">
                    {formatBRL(val)}{taxa > 0 && <span className="ml-1 text-xs text-amber-600">+{formatBRL(taxa)}</span>}
                  </span>
                </div>
              )
            })}
            {descontoNum > 0 && (
              <div className="flex justify-between text-gray-500">
                <span>Desconto</span>
                <span>− {formatBRL(descontoNum)}</span>
              </div>
            )}
            {descontoManualItens > 0 && (
              <div className="flex justify-between text-gray-500">
                <span>Desconto nas peças</span>
                <span>− {formatBRL(descontoManualItens)}</span>
              </div>
            )}
            {trocoPg > 0.005 && (
              <div className="flex justify-between text-gray-500">
                <span>Troco (dinheiro)</span>
                <span>{formatBRL(trocoPg)}</span>
              </div>
            )}
          </div>

          <div className="flex justify-between border-t border-gray-100 pt-3 text-lg font-bold text-gray-900">
            <span>Total</span>
            <span className="text-green-600">{formatBRL(totalCobrado)}</span>
          </div>
        </div>

        {temFiado && (
          <label className="mx-6 mt-3 flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm">
            <input disabled={comercialTravado} type="checkbox" checked={combinadoEntrega} onChange={(e) => setCombinadoEntrega(e.target.checked)} className="h-4 w-4 rounded border-gray-300" />
            <span className="font-medium text-blue-700">💵 Pagar em dinheiro na entrega (cobrar na entrega)</span>
          </label>
        )}

        <div className="flex gap-3 border-t border-gray-100 px-6 py-4">
          <button type="button" onClick={onVoltar} disabled={loading}
            className="flex-1 rounded-xl border border-gray-200 py-2.5 text-sm font-medium text-gray-600 hover:bg-gray-50 transition disabled:opacity-50">
            Voltar
          </button>
          <button type="button" onClick={onConfirmar} disabled={loading || faltamPg > 0.01 || sobraPg > 0.01}
            className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-green-600 py-2.5 text-sm font-bold text-white hover:bg-green-700 transition disabled:opacity-50">
            {loading && <Spinner />}{loading ? 'Processando...' : 'Confirmar venda'}
          </button>
        </div>
      </div>
    </div>
  )
}
