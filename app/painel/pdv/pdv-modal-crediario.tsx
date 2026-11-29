'use client'

// Modal F9 — "Crediário · A Receber (Fiado)". Extraído do PDVClient em 29/11/2026.
// Só apresentação: quem calcula saldo, atraso, distribuição e faz a quitação é o
// pai; aqui só desenha as duas visões (por venda e por pessoa) e devolve cliques.
// A única chamada de rede é buscar o saldo de vale-crédito ao escolher a forma,
// igual era no arquivo original.

import { formatBRL } from '@/lib/utils'
import { formaFoiEscolhida } from '@/lib/formas-pagamento'
import { rotulaRotina } from '@/lib/rotina-pagamento'
import { CampoDinheiro } from '@/components/CampoDinheiro'
import { Spinner } from '@/components/Spinner'
import { buscarSaldoCredito } from '@/app/painel/creditos/actions'
import { authToken } from './pdv-api'
import { VALE_RECEB_ID } from './pdv-helpers'
import type { CrediarioItem } from './actions'
import type { FormaPagamento } from './pdv-tipos'

export interface PessoaCrediario {
  nome: string
  n: number
  devendo: number
  temVencido: boolean
}

export interface InfoPessoaCrediario {
  limite?: number | null
  rotina?: string | null
}

export function ModalCrediario({ visao, setVisao, busca, setBusca, itens, filtrado, carregando, totalDividas, totalPago, totalAtraso, totalAVencer, subtotalSelecionado, selecionados, setSelecionados, todosVisivelSelecionados, totalQuitar, distribuirTotalQuitar, formaQuitar, setFormaQuitar, saldoCreditoLote, setSaldoCreditoLote, trocoQuitar, pagando, onQuitar, clienteDoLote, pessoasCrediario, infoPessoas, statusCrediario, codCrediario, restante, valoresQuitar, setValoresQuitar, onAbrirRecebimento, onVerVenda, pagoOk, lojaId, formasRecebimento, onFechar }: {
  visao: 'vendas' | 'pessoas'
  setVisao: (v: 'vendas' | 'pessoas') => void
  busca: string
  setBusca: (v: string) => void
  itens: CrediarioItem[]
  filtrado: CrediarioItem[]
  carregando: boolean
  totalDividas: number
  totalPago: number
  totalAtraso: number
  totalAVencer: number
  subtotalSelecionado: number
  selecionados: Set<string>
  setSelecionados: (s: Set<string> | ((prev: Set<string>) => Set<string>)) => void
  todosVisivelSelecionados: boolean
  totalQuitar: string
  distribuirTotalQuitar: (v: number) => void
  formaQuitar: string
  setFormaQuitar: (v: string) => void
  saldoCreditoLote: number
  setSaldoCreditoLote: (v: number) => void
  trocoQuitar: number
  pagando: boolean
  onQuitar: (forma: string) => void
  clienteDoLote: () => string | null
  pessoasCrediario: PessoaCrediario[]
  infoPessoas: Record<string, InfoPessoaCrediario | undefined>
  statusCrediario: (dataVencimento: string | null) => { label: string; cor: string }
  codCrediario: (item: CrediarioItem) => string
  restante: (item: CrediarioItem) => number
  valoresQuitar: Record<string, number>
  setValoresQuitar: (fn: (v: Record<string, number>) => Record<string, number>) => void
  onAbrirRecebimento: (item: CrediarioItem) => void
  onVerVenda: (vendaId: string) => void
  pagoOk: boolean
  lojaId: string
  formasRecebimento: FormaPagamento[]
  onFechar: () => void
}) {
  return (
    <div className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col rounded-2xl bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-gray-100 px-6 py-4">
          <h3 className="text-lg font-bold text-gray-900">Crediário — A Receber (Fiado)</h3>
          <button type="button" onClick={onFechar}
            className="text-gray-400 hover:text-gray-600 text-sm">✕</button>
        </div>

        {/* Filtros */}
        <div className="flex items-center gap-3 border-b border-gray-100 px-6 py-3">
          <div className="flex shrink-0 rounded-lg border border-gray-200 bg-gray-50 p-0.5 text-xs font-semibold">
            <button type="button" onClick={() => setVisao('vendas')}
              className={`rounded-md px-2.5 py-1.5 transition ${visao === 'vendas' ? 'bg-white text-blue-700 shadow-sm' : 'text-gray-500'}`}>
              Por venda
            </button>
            <button type="button" onClick={() => setVisao('pessoas')}
              className={`rounded-md px-2.5 py-1.5 transition ${visao === 'pessoas' ? 'bg-white text-blue-700 shadow-sm' : 'text-gray-500'}`}>
              Por pessoa
            </button>
          </div>
          <input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar por cliente ou código da venda..."
            className="flex-1 rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          {busca && (
            <button type="button" onClick={() => setBusca('')}
              className="rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-500 hover:bg-gray-50 transition">
              Limpar
            </button>
          )}
        </div>

        {/* Cards de resumo */}
        {itens.length > 0 && (
          <div className="grid grid-cols-5 divide-x divide-gray-100 border-b border-gray-100">
            {[
              { label: 'Saldo devedor', valor: totalDividas, cor: 'text-gray-900' },
              { label: 'Já pago (parcial)', valor: totalPago, cor: 'text-green-600' },
              { label: 'Em atraso', valor: totalAtraso, cor: 'text-red-600' },
              { label: 'A vencer', valor: totalAVencer, cor: 'text-gray-700' },
              { label: 'Selecionado p/ cobrar', valor: subtotalSelecionado, cor: 'text-blue-700' },
            ].map(({ label, valor, cor }) => (
              <div key={label} className="px-5 py-3 text-center">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{label}</p>
                <p className={`mt-0.5 text-base font-bold ${cor}`}>{formatBRL(valor)}</p>
              </div>
            ))}
          </div>
        )}

        {/* Barra de quitação em lote — a seleção já existia e somava, mas não havia
            botão nenhum pra cobrar o selecionado (equipe: "quitar todas de uma vez só"). */}
        {selecionados.size > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-blue-100 bg-blue-50 px-5 py-3">
            <p className="text-sm font-semibold text-blue-900">
              {selecionados.size} {selecionados.size === 1 ? 'nota selecionada' : 'notas selecionadas'} · {formatBRL(subtotalSelecionado)}
            </p>
            <div className="flex items-center gap-2">
              <div className="w-36">
                <span className="mb-0.5 block text-[10px] font-semibold uppercase text-blue-600">Total a receber</span>
                <CampoDinheiro value={parseFloat(totalQuitar) || 0} onChange={distribuirTotalQuitar} />
              </div>
              <select
                value={formaQuitar}
                onChange={(e) => {
                  setFormaQuitar(e.target.value)
                  setSaldoCreditoLote(0)
                  if (e.target.value === VALE_RECEB_ID) {
                    const cid = clienteDoLote()
                    if (cid) {
                      authToken().then((t) => {
                        if (t) buscarSaldoCredito(t, cid, lojaId).then(({ saldo }) => setSaldoCreditoLote(saldo)).catch(() => {})
                      })
                    }
                  }
                }}
                className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">Escolha pagamento</option>
                {formasRecebimento.map((f) => (
                  <option key={f.id} value={f.nome}>{f.nome}</option>
                ))}
                {clienteDoLote() && (
                  <option value={VALE_RECEB_ID}>🎟️ Vale Crédito</option>
                )}
              </select>
              {formaQuitar === VALE_RECEB_ID && (
                <span className="rounded-lg bg-purple-50 px-3 py-2 text-xs font-semibold text-purple-700">
                  Saldo: <b className="tabular-nums">{formatBRL(saldoCreditoLote)}</b> · abate sem entrar na gaveta
                </span>
              )}
              {trocoQuitar > 0.005 && (
                <span className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">
                  💵 Troco: <span className="tabular-nums">{formatBRL(trocoQuitar)}</span>
                </span>
              )}
              <button
                type="button"
                disabled={pagando || !formaFoiEscolhida(formaQuitar)}
                onClick={() => onQuitar(formaQuitar)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-green-600 px-4 py-2 text-sm font-bold text-white transition hover:bg-green-700 disabled:opacity-60"
              >
                {pagando && <Spinner />}
                {pagando ? 'Quitando…' : `Quitar ${formatBRL(subtotalSelecionado)}`}
              </button>
              <button type="button" onClick={() => setSelecionados(new Set())}
                className="px-1 text-sm text-gray-500 transition hover:text-gray-700">
                Limpar
              </button>
            </div>
          </div>
        )}

        {/* Tabela */}
        <div className="flex-1 overflow-y-auto">
          {carregando ? (
            <p className="py-14 text-center text-sm text-gray-400">Carregando...</p>
          ) : filtrado.length === 0 ? (
            <p className="py-14 text-center text-sm text-gray-400">
              {itens.length === 0 ? 'Nenhum fiado em aberto. 🎉' : 'Nenhum resultado para o filtro.'}
            </p>
          ) : visao === 'pessoas' ? (
            /* POR PESSOA — quem deve, quanto, o limite e o combinado de pagamento.
               O saldo alto de quem "paga no fim do dia" é rotina, não inadimplência. */
            <table className="min-w-full divide-y divide-gray-100 text-sm">
              <thead className="sticky top-0 bg-gray-50">
                <tr className="text-left text-xs font-semibold uppercase text-gray-500">
                  <th className="px-4 py-3">Cliente</th>
                  <th className="px-4 py-3">Combinado</th>
                  <th className="px-4 py-3 text-center">Fiados</th>
                  <th className="px-4 py-3 text-right">Devendo</th>
                  <th className="px-4 py-3">Limite</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {pessoasCrediario.map((pp) => {
                  const info = infoPessoas[pp.nome]
                  const limite = info?.limite ?? 0
                  const rot = rotulaRotina(info?.rotina)
                  const pct = limite > 0 ? (pp.devendo / limite) * 100 : null
                  const estourou = pct !== null && pct >= 100
                  return (
                    <tr key={pp.nome} className="hover:bg-blue-50/50 transition">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-gray-800">{pp.nome}</p>
                        {pp.temVencido && <span className="text-[11px] font-semibold text-red-600">tem fiado vencido</span>}
                      </td>
                      <td className="px-4 py-3">
                        {rot
                          ? <span className="inline-flex items-center rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">{rot.icone} {rot.label}</span>
                          : <span className="text-xs text-gray-300">—</span>}
                      </td>
                      <td className="px-4 py-3 text-center text-gray-600">{pp.n}</td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums text-gray-900">{formatBRL(pp.devendo)}</td>
                      <td className="px-4 py-3">
                        {limite > 0 ? (
                          <div className="w-32">
                            <div className="flex justify-between text-[11px] tabular-nums">
                              <span className={estourou ? 'font-bold text-red-600' : 'text-gray-500'}>{Math.round(pct!)}%</span>
                              <span className="text-gray-400">{formatBRL(limite)}</span>
                            </div>
                            <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-gray-100">
                              <div className={`h-full rounded-full ${estourou ? 'bg-red-500' : pct! >= 75 ? 'bg-amber-400' : 'bg-emerald-500'}`}
                                style={{ width: `${Math.min(100, pct!)}%` }} />
                            </div>
                            {estourou && <p className="mt-0.5 text-[10px] font-semibold text-red-600">estourou o limite</p>}
                          </div>
                        ) : <span className="text-xs text-gray-300">sem limite</span>}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button type="button"
                          onClick={() => { setBusca(pp.nome); setVisao('vendas') }}
                          className="rounded-lg border border-blue-200 px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50 transition">
                          ver fiados →
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          ) : (
            <table className="min-w-full divide-y divide-gray-100 text-sm">
              <thead className="sticky top-0 bg-gray-50">
                <tr className="text-left text-xs font-semibold uppercase text-gray-500">
                  <th className="px-4 py-3">
                    <input type="checkbox"
                      checked={todosVisivelSelecionados}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelecionados(new Set(filtrado.map((i) => i.id)))
                        } else {
                          setSelecionados(new Set())
                        }
                      }}
                      className="rounded border-gray-300"
                    />
                  </th>
                  <th className="px-2 py-3">Ações</th>
                  <th className="px-4 py-3">Cód Venda</th>
                  <th className="px-4 py-3">Cliente</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3 text-right">Pago</th>
                  <th className="px-4 py-3 text-right">Restante</th>
                  <th className="px-4 py-3 text-right">Receber agora</th>
                  <th className="px-4 py-3">Vencimento</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {filtrado.map((item) => {
                  const st = statusCrediario(item.data_vencimento)
                  const sel = selecionados.has(item.id)
                  return (
                    <tr key={item.id} className={`hover:bg-blue-50/60 ${sel ? 'bg-blue-50' : ''}`}>
                      <td className="px-4 py-3">
                        <input type="checkbox" checked={sel}
                          onChange={(e) => setSelecionados((prev) => {
                            const next = new Set(prev)
                            e.target.checked ? next.add(item.id) : next.delete(item.id)
                            return next
                          })}
                          className="rounded border-gray-300"
                        />
                      </td>
                      <td className="px-2 py-3">
                        <button
                          type="button"
                          onClick={() => onAbrirRecebimento(item)}
                          title="Registrar recebimento"
                          className="flex h-7 w-7 items-center justify-center rounded-full border border-green-300 bg-green-50 text-green-700 hover:bg-green-100 transition text-sm font-bold">
                          $
                        </button>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {item.venda_id ? (
                          <button
                            type="button"
                            onClick={() => onVerVenda(item.venda_id!)}
                            className="text-blue-600 hover:text-blue-800 hover:underline font-semibold transition"
                            title="Ver detalhes da venda"
                          >
                            {codCrediario(item)}
                          </button>
                        ) : (
                          <span className="text-gray-500">{codCrediario(item)}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-gray-800">{item.pessoa_nome ?? <span className="text-gray-400 italic">—</span>}</td>
                      <td className={`px-4 py-3 font-semibold ${st.cor}`}>{st.label}</td>
                      <td className="px-4 py-3 text-right text-gray-500">{formatBRL(item.valor)}</td>
                      <td className="px-4 py-3 text-right text-green-600 font-medium">{item.valor_pago > 0 ? formatBRL(item.valor_pago) : '—'}</td>
                      <td className="px-4 py-3 text-right font-bold text-gray-900">{formatBRL(item.valor - (item.valor_pago ?? 0))}</td>
                      <td className="px-4 py-3 text-right">
                        {sel ? (
                          <input type="number" min="0" max={restante(item)} step="0.01"
                            value={valoresQuitar[item.id] ?? restante(item)}
                            onChange={(e) => setValoresQuitar((v) => ({ ...v, [item.id]: Math.min(restante(item), Math.max(0, Number(e.target.value) || 0)) }))}
                            className="w-24 rounded-lg border border-blue-300 px-2 py-1 text-right font-semibold text-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-500" />
                        ) : <span className="text-gray-300">—</span>}
                      </td>
                      <td className="px-4 py-3 text-gray-500">
                        {item.data_vencimento
                          ? (() => { const s = item.data_vencimento; const d = new Date(s.length === 10 ? s + 'T12:00:00' : s); return isNaN(d.getTime()) ? '—' : d.toLocaleDateString('pt-BR') })()
                          : '—'}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Rodapé simples — só totais + feedback */}
        <div className="border-t border-gray-100 px-6 py-3">
          <div className="flex items-center justify-between text-sm">
            <span className="text-gray-500">Total em aberto</span>
            <span className="font-bold text-gray-900">{formatBRL(totalDividas)}</span>
          </div>
          {pagoOk && (
            <p className="mt-2 text-center text-sm font-medium text-green-600">✓ Pagamento registrado com sucesso.</p>
          )}
        </div>
      </div>
    </div>
  )
}
