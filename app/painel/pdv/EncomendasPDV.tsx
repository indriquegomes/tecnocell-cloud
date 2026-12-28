'use client'

import { useState } from 'react'
import Link from 'next/link'
import { formatBRL, formatDate } from '@/lib/utils'

export type EncomendaPDV = {
  id: string
  pessoa_nome: string
  item_nome: string
  quantidade: number
  valor_venda: number | null
  sinal: number
  sinal_destino: string | null
  status: string
  chegou_em: string | null
  created_at: string
}

// Botão "ENCOMENDAS COMPRADAS" do PDV: abre a lista da loja ativa.
//
// O PDV é balcão: o vendedor precisa de duas respostas rápidas — o que está para
// chegar (cliente pergunta "chegou?") e o que já chegou sem o cliente levar. Lista
// longa no meio da tela atrapalha a venda; por isso fica atrás do botão.
export function EncomendasPDV({ aChegar, chegaram }: { aChegar: EncomendaPDV[]; chegaram: EncomendaPDV[] }) {
  const [aberta, setAberta] = useState(false)
  const total = aChegar.length + chegaram.length

  return (
    <>
      <button
        type="button"
        onClick={() => setAberta((v) => !v)}
        className="rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 transition"
        title="Ver as encomendas da loja ativa"
      >
        📦 ENCOMENDAS COMPRADAS ({total})
      </button>

      {aberta && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4 overflow-y-auto" onClick={() => setAberta(false)}>
          <div className="w-full max-w-3xl rounded-2xl bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-gray-100 px-5 py-3">
              <p className="text-base font-bold text-gray-900">📦 Encomendas da loja</p>
              <button type="button" onClick={() => setAberta(false)}
                className="rounded-lg px-2 py-1 text-sm text-gray-500 hover:bg-gray-100">fechar ✕</button>
            </div>

            <div className="max-h-[65vh] space-y-4 overflow-y-auto px-5 py-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-amber-700">A chegar ({aChegar.length})</p>
                {aChegar.length === 0 ? (
                  <p className="mt-1 text-sm text-gray-400">Nenhuma encomenda para chegar.</p>
                ) : (
                  <ul className="mt-2 divide-y divide-gray-50">
                    {aChegar.map((e) => (
                      <li key={e.id} className="flex flex-wrap items-center gap-2 py-1.5 text-sm">
                        <span className="font-semibold text-gray-800">{e.pessoa_nome}</span>
                        <span className="text-gray-600">· {e.item_nome} ({e.quantidade} un)</span>
                        {e.status === 'comprada' && <span className="rounded bg-blue-50 px-1.5 text-[11px] font-semibold text-blue-700">comprada</span>}
                        {e.sinal > 0 && <span className="text-xs text-gray-500">sinal {formatBRL(e.sinal)}</span>}
                        <span className="ml-auto text-xs text-gray-400">pedida {formatDate(e.created_at)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-emerald-700">Chegaram — cliente não veio ({chegaram.length})</p>
                {chegaram.length === 0 ? (
                  <p className="mt-1 text-sm text-gray-400">Nenhuma encomenda esperando o cliente.</p>
                ) : (
                  <ul className="mt-2 divide-y divide-gray-50">
                    {chegaram.map((e) => (
                      <li key={e.id} className="flex flex-wrap items-center gap-2 py-1.5 text-sm">
                        <span className="font-semibold text-gray-800">{e.pessoa_nome}</span>
                        <span className="text-gray-600">· {e.item_nome} ({e.quantidade} un)</span>
                        {e.chegou_em && <span className="text-xs text-emerald-600">chegou {formatDate(e.chegou_em)}</span>}
                        {e.sinal > 0 && !e.sinal_destino && <span className="text-xs text-amber-700">sinal sem destino</span>}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-gray-100 px-5 py-3">
              <p className="text-[11px] text-gray-400">
                O aviso sai quando a encomenda é marcada como entregue, ou quando a venda do mesmo cliente com o mesmo produto sai aqui.
              </p>
              <Link href="/painel/estoque/encomendas" className="shrink-0 rounded-lg bg-[#1B6CA8] px-4 py-2 text-sm font-semibold text-white hover:bg-[#155a8c] transition">
                Abrir em Estoque → Encomendas
              </Link>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
