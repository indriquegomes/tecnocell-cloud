'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { marcarPedidoSemEstoque, excluirPedidoSemEstoque, type PedidoSemEstoque } from './actions'

const ROTULO: Record<string, string> = {
  novo: 'Aguardando',
  comprado: 'Comprado no fornecedor',
  chegou: 'Chegou',
  descartado: 'Descartado',
}
const CORES: Record<string, string> = {
  novo: 'bg-amber-100 text-amber-700',
  comprado: 'bg-blue-100 text-blue-700',
  chegou: 'bg-emerald-100 text-emerald-700',
  descartado: 'bg-gray-100 text-gray-500',
}

const dataHora = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }) : '—'

export function PedidosSemEstoqueClient({
  linhas,
  lojas,
}: {
  linhas: PedidoSemEstoque[]
  lojas: { id: string; nome: string }[]
}) {
  const router = useRouter()
  // estado simples de "salvando" — o router.refresh() fica FORA de transição
  // (no Next 16, refresh dentro de useTransition deixa a tela parada).
  const [pendenteId, setPendenteId] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [filtro, setFiltro] = useState<'todos' | 'novo' | 'comprado' | 'chegou' | 'descartado'>('todos')
  const [busca, setBusca] = useState('')

  const nomeLoja = new Map(lojas.map((l) => [l.id, l.nome]))

  const visiveis = linhas
    .filter((l) => filtro === 'todos' || l.status === filtro)
    .filter((l) => !busca.trim() || `${l.item_nome} ${l.cliente_nome ?? ''}`.toLowerCase().includes(busca.trim().toLowerCase()))

  async function agir(id: string, fn: () => Promise<{ ok: boolean; erro?: string }>) {
    setPendenteId(id)
    setMsg(null)
    try {
      const r = await fn()
      if (!r.ok && r.erro) setMsg(r.erro)
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Não deu pra atualizar.')
    } finally {
      setPendenteId(null)
    }
    router.refresh()
  }

  const contagem = (s: string) => (s === 'todos' ? linhas.length : linhas.filter((l) => l.status === s).length)

  return (
    <div className="space-y-3">
      {msg && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{msg}</div>}

      <div className="flex flex-wrap items-center gap-2">
        {(['todos', 'novo', 'comprado', 'chegou', 'descartado'] as const).map((f) => (
          <button
            key={f}
            onClick={() => setFiltro(f)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${filtro === f ? 'bg-[#1B6CA8] text-white' : 'border border-gray-200 bg-white text-gray-600 hover:bg-gray-50'}`}
          >
            {f === 'todos' ? 'Todos' : ROTULO[f]} ({contagem(f)})
          </button>
        ))}
        <input
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Filtrar item ou cliente…"
          className="field ml-auto w-56 text-xs"
        />
      </div>

      <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white shadow-sm">
        <table className="min-w-full divide-y divide-gray-100 text-sm">
          <thead className="bg-gray-50">
            <tr className="text-left text-xs uppercase text-gray-500">
              <th className="px-3 py-2">Item pedido</th>
              <th className="px-3 py-2 text-center">Vezes</th>
              <th className="px-3 py-2 text-center">Qtd</th>
              <th className="px-3 py-2">Cliente</th>
              <th className="px-3 py-2">Loja</th>
              <th className="px-3 py-2">Última vez</th>
              <th className="px-3 py-2">Situação</th>
              <th className="px-3 py-2 text-center">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {visiveis.length === 0 ? (
              <tr><td colSpan={8} className="px-3 py-10 text-center text-gray-400">Nenhum pedido com esse filtro.</td></tr>
            ) : visiveis.map((l) => {
              const ocupado = pendenteId === l.id
              return (
                <tr key={l.id} className="hover:bg-blue-50/40 transition">
                  <td className="px-3 py-2">
                    <p className="font-medium text-gray-800">{l.item_nome}</p>
                    {l.produto_id && <p className="text-[11px] text-amber-700">sem estoque — peça já cadastrada</p>}
                    {l.observacao && <p className="text-[11px] text-gray-400">{l.observacao}</p>}
                  </td>
                  <td className="px-3 py-2 text-center font-semibold tabular-nums text-gray-800">{l.vezes}</td>
                  <td className="px-3 py-2 text-center tabular-nums text-gray-600">{l.quantidade}</td>
                  <td className="px-3 py-2 text-gray-600">
                    {l.cliente_nome ?? '—'}
                    {l.cliente_telefone && <p className="text-[11px] text-gray-400">{l.cliente_telefone}</p>}
                  </td>
                  <td className="px-3 py-2 text-gray-600">{l.loja_id ? (nomeLoja.get(l.loja_id) ?? '—') : '—'}</td>
                  <td className="px-3 py-2 whitespace-nowrap text-gray-500">{dataHora(l.ultima_vez)}</td>
                  <td className="px-3 py-2">
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${CORES[l.status] ?? 'bg-gray-100 text-gray-600'}`}>
                      {ROTULO[l.status] ?? l.status}
                    </span>
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap items-center justify-center gap-1">
                      {l.status === 'novo' && (
                        <button disabled={ocupado} onClick={() => agir(l.id, () => marcarPedidoSemEstoque(l.id, 'comprado'))}
                          className="rounded bg-blue-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
                          Comprado no fornecedor
                        </button>
                      )}
                      {(l.status === 'novo' || l.status === 'comprado') && (
                        <button disabled={ocupado} onClick={() => agir(l.id, () => marcarPedidoSemEstoque(l.id, 'chegou'))}
                          className="rounded bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
                          Chegou
                        </button>
                      )}
                      {l.status !== 'descartado' ? (
                        <button disabled={ocupado} onClick={() => agir(l.id, () => marcarPedidoSemEstoque(l.id, 'descartado'))}
                          className="rounded border border-gray-200 px-2 py-1 text-[11px] font-semibold text-gray-500 hover:bg-gray-50 disabled:opacity-50">
                          Descartar
                        </button>
                      ) : (
                        <button disabled={ocupado} onClick={() => agir(l.id, () => marcarPedidoSemEstoque(l.id, 'novo'))}
                          className="rounded border border-gray-200 px-2 py-1 text-[11px] font-semibold text-blue-600 hover:bg-blue-50 disabled:opacity-50">
                          Reabrir
                        </button>
                      )}
                      <button disabled={ocupado} onClick={() => { if (!confirm('Excluir este pedido?')) return; void agir(l.id, () => excluirPedidoSemEstoque(l.id)) }}
                        className="rounded border border-rose-200 px-2 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50">
                        Excluir
                      </button>
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <p className="text-[11px] leading-snug text-gray-400">
        "Vezes" é quantas vezes o mesmo item foi pedido nesta loja enquanto estava aguardando — serve para priorizar a
        compra. O mesmo item pedido de novo soma aqui em vez de criar linha nova.
      </p>
    </div>
  )
}
