'use client'

import { useState } from 'react'
import { registrarPedidoSemEstoque } from '../estoque/pedidos-sem-estoque/actions'
import { authToken } from './pdv-api'

// "CLIENTE PEDIU — NÃO TEMOS" — anotação rápida da demanda do balcão.
//
// Aberto da busca do PDV (item não encontrado) ou da peça zerada. Salva em
// `pedidos_sem_estoque` e o dono vê em Estoque → "Pedidos que não temos".
export function ModalPedidoSemEstoque({
  nomeInicial,
  produtoId,
  cliente,
  lojaId,
  onFechar,
}: {
  nomeInicial: string
  produtoId: string | null
  cliente: { id: string; nome: string; telefone?: string | null } | null
  lojaId: string
  onFechar: () => void
}) {
  const [nome, setNome] = useState(nomeInicial)
  const [qtd, setQtd] = useState('1')
  const [obs, setObs] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [salvo, setSalvo] = useState<{ vezes: number; novo: boolean } | null>(null)

  async function salvar() {
    if (salvando) return
    const item = nome.trim()
    if (item.length < 2) { setErro('Digite o nome do item que o cliente pediu.'); return }
    setSalvando(true)
    setErro(null)
    try {
      const r = await registrarPedidoSemEstoque(await authToken(), {
        itemNome: item,
        produtoId,
        quantidade: Math.max(1, Number(qtd) || 1),
        observacao: obs || null,
        pessoaId: cliente?.id ?? null,
        clienteNome: cliente?.nome ?? null,
        clienteTelefone: cliente?.telefone ?? null,
        lojaId: lojaId || null,
      })
      if (!r.ok) { setErro(r.erro ?? 'Não deu pra anotar.'); return }
      setSalvo({ vezes: r.vezes ?? 1, novo: r.novo !== false })
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não deu pra anotar.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/30 p-3 sm:p-8" onClick={onFechar}>
      <div className="w-full max-w-md rounded-xl border border-amber-300 bg-white p-4 shadow-xl space-y-3" onClick={(e) => e.stopPropagation()}>
        <div>
          <p className="text-sm font-semibold text-gray-800">Cliente pediu — não temos</p>
          <p className="text-[11px] text-gray-500">
            Vai para <b>Estoque → Pedidos que não temos</b>. Pedir o mesmo item de novo soma no mesmo pedido.
          </p>
        </div>

        {salvo ? (
          <div className="space-y-3">
            <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
              ✓ Anotado: <b>{nome.trim()}</b>
              {salvo.novo ? ' (primeira vez que pedem)' : ` — ${salvo.vezes}ª vez que pedem este item`}.
            </p>
            <div className="flex gap-2">
              <button type="button" onClick={onFechar}
                className="rounded-lg bg-[#1B6CA8] px-4 py-2 text-sm font-semibold text-white hover:bg-[#155a8a]">
                Fechar
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="space-y-2">
              <label className="block text-xs text-gray-500">
                Item que o cliente pediu
                <input value={nome} onChange={(e) => setNome(e.target.value)} className="field mt-1 text-sm" autoFocus />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="block text-xs text-gray-500">
                  Quantidade
                  <input value={qtd} onChange={(e) => setQtd(e.target.value)} inputMode="numeric" className="field mt-1 text-sm" />
                </label>
                <div className="rounded-lg bg-gray-50 px-3 py-2 text-[11px] text-gray-600">
                  {cliente ? <>Cliente: <b>{cliente.nome}</b></> : <>Sem cliente identificado (opcional)</>}
                  {produtoId && <p className="text-amber-700">peça já cadastrada — sem estoque</p>}
                </div>
              </div>
              <label className="block text-xs text-gray-500">
                Observação <span className="text-gray-400">(opcional)</span>
                <input value={obs} onChange={(e) => setObs(e.target.value)} placeholder="ex: modelo, cor, marca…" className="field mt-1 text-sm" />
              </label>
            </div>

            {erro && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{erro}</p>}

            <div className="flex gap-2">
              <button type="button" disabled={salvando} onClick={() => { void salvar() }}
                className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-600 disabled:opacity-50">
                {salvando ? 'Anotando…' : 'Anotar na lista'}
              </button>
              <button type="button" onClick={onFechar}
                className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50">
                Cancelar
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
