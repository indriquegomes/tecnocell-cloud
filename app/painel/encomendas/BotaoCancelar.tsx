'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { cancelarEncomenda } from './actions'
import { formatBRL } from '@/lib/utils'
import { textoAvisoCancelamento, SINAL_DESTINO_LABEL, type SinalDestino } from '@/lib/encomendas'

// Cancelar encomenda com as três respostas obrigatórias: motivo, cliente avisado e
// destino do sinal. Sem isso a encomenda não sai — cancelada com sinal pago e cliente
// sem resposta é dinheiro que fica devendo e ninguém lembra.
export function BotaoCancelar({
  id, cliente, item, sinal,
}: {
  id: string
  cliente: string
  item: string
  sinal: number
}) {
  const router = useRouter()
  const [aberto, setAberto] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [avisado, setAvisado] = useState(false)
  const [destino, setDestino] = useState<SinalDestino | ''>(sinal > 0 ? '' : 'sem_sinal')
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [copiado, setCopiado] = useState(false)

  const texto = textoAvisoCancelamento({ pessoa_nome: cliente, item_nome: item, sinal })

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(texto)
      setCopiado(true)
      setTimeout(() => setCopiado(false), 2000)
    } catch { setErro('Não deu pra copiar — selecione o texto e copie na mão.') }
  }

  const salvar = async () => {
    setErro('')
    if (!motivo.trim()) { setErro('Escreva o motivo.'); return }
    if (sinal > 0 && !destino) { setErro('Diga o que fazer com o sinal do cliente.'); return }
    setSalvando(true)
    const r = await cancelarEncomenda({ id, motivo, clienteAvisado: avisado, sinalDestino: destino || null })
    setSalvando(false)
    if ('erro' in r && r.erro) { setErro(r.erro); return }
    setAberto(false)
    router.refresh()
  }

  if (!aberto) {
    return (
      <button type="button" onClick={() => setAberto(true)}
        className="rounded-lg border border-gray-200 px-2.5 py-1 text-xs font-medium text-gray-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600 transition">
        Cancelar
      </button>
    )
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-xl text-left">
        <h3 className="text-base font-bold text-gray-900">Cancelar encomenda</h3>
        <p className="mt-0.5 text-xs text-gray-500">
          {cliente} · {item}{sinal > 0 ? ` · sinal ${formatBRL(sinal)}` : ''}
        </p>

        <div className="mt-4 space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">Motivo <span className="text-red-500">*</span></label>
            <input value={motivo} onChange={(e) => setMotivo(e.target.value)} className="field"
              placeholder="Ex: fornecedor não tinha a peça nesta data" />
          </div>

          <div className="rounded-xl bg-gray-50 p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Mensagem para o cliente</p>
            <p className="mt-2 whitespace-pre-line text-sm text-gray-700">{texto}</p>
            <button type="button" onClick={copiar}
              className="mt-2 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-600 hover:bg-gray-50">
              {copiado ? '✓ Copiado' : 'Copiar mensagem'}
            </button>
          </div>

          {sinal > 0 && (
            <div>
              <p className="mb-1.5 text-sm font-medium text-gray-700">
                Sinal de {formatBRL(sinal)} — o que o cliente decidiu? <span className="text-red-500">*</span>
              </p>
              <div className="space-y-1.5">
                {(['devolver_pix', 'credito', 'esperar'] as SinalDestino[]).map((d) => (
                  <label key={d} className="flex cursor-pointer items-start gap-2 text-sm text-gray-700">
                    <input type="radio" name={`destino-${id}`} checked={destino === d} onChange={() => setDestino(d)} className="mt-1" />
                    <span>
                      {SINAL_DESTINO_LABEL[d]}
                      {d === 'devolver_pix' && (
                        <span className="block text-xs text-gray-400">
                          Abre conta a pagar em PIX e tira o vale do saldo. Nunca em espécie, para não quebrar o caixa do dia.
                        </span>
                      )}
                      {d === 'esperar' && <span className="block text-xs text-gray-400">A encomenda continua aberta.</span>}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}

          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={avisado} onChange={(e) => setAvisado(e.target.checked)} className="rounded border-gray-300" />
            Já mandei a mensagem para o cliente
          </label>

          {erro && <p className="text-sm font-medium text-red-600">✗ {erro}</p>}

          <div className="flex items-center gap-2">
            <button type="button" onClick={salvar} disabled={salvando}
              className="rounded-xl bg-[#1B6CA8] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#155a8c] disabled:opacity-50">
              {salvando ? 'Salvando...' : destino === 'esperar' ? 'Registrar que vai esperar' : 'Cancelar encomenda'}
            </button>
            <button type="button" onClick={() => setAberto(false)}
              className="rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-medium text-gray-600 hover:bg-gray-50">
              Voltar
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
