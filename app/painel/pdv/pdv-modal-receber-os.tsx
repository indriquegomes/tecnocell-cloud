'use client'

// Modal "Receber OS" do PDV — busca a ordem de serviço pelo número e recebe.
// Extraído de PDVClient.tsx em 29/11/2026. Só apresentação: estado e as chamadas
// de servidor continuam no PDVClient, chegam aqui por props.

import { formatBRL } from '@/lib/utils'
import type { FormaPagamento } from './pdv-tipos'

export interface OsParaReceber {
  id: string
  numero: number
  pessoa_nome: string | null
  equipamento: string | null
  total: number
  recebido_em: string | null
}

export function ModalReceberOS({ osNumInput, setOsNumInput, osReceb, buscandoOS, buscarOS, formaOSReceb, setFormaOSReceb, formasRecebimento, confirmarReceberOS, recebendoOS, msgOSReceb, onFechar }: {
  osNumInput: string
  setOsNumInput: (v: string) => void
  osReceb: OsParaReceber | null
  buscandoOS: boolean
  buscarOS: () => void
  formaOSReceb: string
  setFormaOSReceb: (v: string) => void
  formasRecebimento: FormaPagamento[]
  confirmarReceberOS: () => void
  recebendoOS: boolean
  msgOSReceb: string
  onFechar: () => void
}) {
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4" onClick={onFechar}>
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-gray-900">🔧 Receber Ordem de Serviço</h3>
          <button onClick={onFechar} className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 transition">✕</button>
        </div>
        <div className="mt-4 flex gap-2">
          <input value={osNumInput} onChange={(e) => setOsNumInput(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && buscarOS()}
            type="number" placeholder="Nº da OS" className="field flex-1" autoFocus />
          <button onClick={buscarOS} disabled={buscandoOS} className="rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50 transition">{buscandoOS ? '...' : 'Buscar'}</button>
        </div>
        {osReceb && (
          <div className="mt-4 rounded-xl border border-gray-200 p-3">
            <p className="text-sm font-semibold text-gray-800">OS #{osReceb.numero} · {osReceb.pessoa_nome ?? 'Consumidor'}</p>
            <p className="text-xs text-gray-500">{osReceb.equipamento ?? '—'}</p>
            <p className="mt-1 text-2xl font-extrabold text-green-600">{formatBRL(osReceb.total)}</p>
            {!osReceb.recebido_em && (
              <div className="mt-3">
                <label className="block text-xs text-gray-500 mb-1">Forma de pagamento</label>
                <select value={formaOSReceb} onChange={(e) => setFormaOSReceb(e.target.value)} className="field w-full">
                  {formasRecebimento.map((f) => <option key={f.id} value={f.nome}>{f.nome}</option>)}
                </select>
                <button onClick={confirmarReceberOS} disabled={recebendoOS || !formaOSReceb}
                  className="mt-3 w-full rounded-xl bg-green-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-green-700 disabled:opacity-50 transition">{recebendoOS ? 'Recebendo…' : 'Confirmar recebimento'}</button>
              </div>
            )}
          </div>
        )}
        {msgOSReceb && <p className={`mt-3 rounded-lg px-3 py-2 text-sm ${msgOSReceb.startsWith('✓') ? 'bg-green-50 text-green-700' : 'bg-amber-50 text-amber-700'}`}>{msgOSReceb}</p>}
      </div>
    </div>
  )
}
