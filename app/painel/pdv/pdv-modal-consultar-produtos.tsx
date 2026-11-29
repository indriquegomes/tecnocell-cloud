'use client'

// Modal "Consultar Produtos" do PDV (busca + ficha rica + saldo por depósito).
// Extraído de PDVClient.tsx em 29/11/2026. Só apresentação: busca, preço e carrinho
// continuam no PDVClient e chegam por props.

import { formatBRL } from '@/lib/utils'
import type { Deposito, Produto } from './pdv-tipos'

export function ModalConsultarProdutos({ fecharFicha, buscaFichaRef, buscaFicha, setBuscaFicha, fichaSel, setFichaSel, fichaFiltrados, precoDoProduto, depositos, depositoId, copiarFicha, copiadoFicha, adicionarAoCarrinho }: {
  fecharFicha: () => void
  buscaFichaRef: React.RefObject<HTMLInputElement | null>
  buscaFicha: string
  setBuscaFicha: (v: string) => void
  fichaSel: Produto | null
  setFichaSel: (p: Produto | null) => void
  fichaFiltrados: Produto[]
  precoDoProduto: (p: Produto) => number
  depositos: Deposito[]
  depositoId: string
  copiarFicha: () => void
  copiadoFicha: boolean
  adicionarAoCarrinho: (p: Produto) => void
}) {
  return (
    <div className="animate-fade-in fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 pt-16">
      <div className="w-full max-w-lg rounded-2xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-gray-100 px-5 py-3">
          <h3 className="text-base font-bold text-gray-900">Consultar Produtos</h3>
          <button type="button" onClick={fecharFicha}
            className="text-lg leading-none text-gray-400 hover:text-gray-600">✕</button>
        </div>

        <div className="px-5 py-4 space-y-4">
          {/* Busca própria do modal */}
          <div className="relative">
            <label className="mb-1 block text-xs font-medium text-gray-500">Selecione o produto</label>
            <input
              ref={buscaFichaRef}
              value={buscaFicha}
              onChange={(e) => { setBuscaFicha(e.target.value); setFichaSel(null) }}
              placeholder="Buscar por nome ou código..."
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {!fichaSel && buscaFicha.length >= 1 && fichaFiltrados.length > 0 && (
              <div className="absolute left-0 right-0 z-10 mt-1 max-h-60 overflow-auto rounded-lg border border-gray-200 bg-white shadow-lg">
                {fichaFiltrados.map((p) => (
                  <button key={p.id} type="button"
                    onMouseDown={(e) => { e.preventDefault(); setFichaSel(p); setBuscaFicha(p.nome) }}
                    className="block w-full border-b border-gray-50 px-3 py-2 text-left text-sm last:border-0 hover:bg-blue-50">
                    <span className="font-medium text-gray-800">{p.nome}</span>
                    {p.codigo && <span className="text-gray-400"> · {p.codigo}</span>}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Ficha rica do produto selecionado */}
          {fichaSel && (
            <div className="space-y-3">
              <div className="flex gap-4">
                <div className="shrink-0">
                  {fichaSel.imagem_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={fichaSel.imagem_url} alt={fichaSel.nome}
                      className="h-28 w-28 rounded-lg border border-gray-100 bg-gray-50 object-contain" />
                  ) : (
                    <div className="flex h-28 w-28 items-center justify-center rounded-lg border border-gray-100 bg-gray-50 text-4xl text-gray-200">📦</div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <h4 className="font-bold leading-snug text-gray-900">{fichaSel.nome}</h4>
                  <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                    <div>
                      <span className="text-gray-400">Código</span>
                      <p className="font-medium text-gray-700">{fichaSel.codigo || '—'}</p>
                    </div>
                    <div>
                      <span className="text-gray-400">Marca</span>
                      <p className="font-medium text-gray-700">{fichaSel.marca || '—'}</p>
                    </div>
                    <div>
                      <span className="text-gray-400">Categoria</span>
                      <p className="font-medium text-gray-700">{fichaSel.categoria || '—'}</p>
                    </div>
                    <div>
                      <span className="text-gray-400">Gaveta</span>
                      <p className="font-medium text-gray-700">{fichaSel.prateleira || '—'}</p>
                    </div>
                    <div>
                      <span className="text-gray-400">Preço de venda</span>
                      <p className="font-bold text-green-600">{formatBRL(precoDoProduto(fichaSel))}</p>
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <p className="mb-1 text-xs font-medium text-gray-500">Saldo por depósito</p>
                <div className="divide-y divide-gray-50 rounded-lg border border-gray-100">
                  {depositos.map((d) => {
                    const qtd = fichaSel.estoquePorDeposito[d.id] ?? 0
                    const atual = d.id === depositoId
                    return (
                      <div key={d.id} className={`flex justify-between px-3 py-1.5 text-sm ${atual ? 'bg-blue-50/60' : ''}`}>
                        <span className="text-gray-600">{d.nome}{atual && ' (atual)'}</span>
                        <span className={qtd > 0 ? 'font-semibold text-gray-800' : 'text-gray-300'}>
                          {qtd > 0 ? `${qtd} un.` : '—'}
                        </span>
                      </div>
                    )
                  })}
                </div>
              </div>

              {fichaSel.descricao && (
                <p className="text-xs leading-relaxed text-gray-500">{fichaSel.descricao}</p>
              )}
            </div>
          )}
        </div>

        <div className="flex gap-3 border-t border-gray-100 px-5 py-3">
          <button type="button"
            onClick={copiarFicha}
            disabled={!fichaSel}
            className="rounded-xl border border-blue-200 bg-blue-50 px-5 py-2.5 text-sm font-semibold text-blue-700 hover:bg-blue-100 transition disabled:opacity-40">
            {copiadoFicha ? 'Copiado ✓' : 'Copiar'}
          </button>
          <button type="button"
            onClick={() => { setFichaSel(null); setBuscaFicha(''); buscaFichaRef.current?.focus() }}
            className="rounded-xl border border-gray-200 px-5 py-2.5 text-sm font-medium text-gray-600 hover:bg-gray-50 transition">
            Limpar
          </button>
          <button type="button" onClick={fecharFicha}
            className="flex-1 rounded-xl border border-gray-200 py-2.5 text-sm font-medium text-gray-600 hover:bg-gray-50 transition">
            Fechar
          </button>
          <button
            type="button"
            onClick={() => { if (fichaSel) { adicionarAoCarrinho(fichaSel); fecharFicha() } }}
            disabled={!fichaSel || (fichaSel.estoquePorDeposito[depositoId] ?? 0) <= 0}
            className="flex-1 rounded-xl bg-blue-600 py-2.5 text-sm font-bold text-white hover:bg-blue-700 transition disabled:opacity-40"
          >
            + Adicionar
          </button>
        </div>
      </div>
    </div>
  )
}
