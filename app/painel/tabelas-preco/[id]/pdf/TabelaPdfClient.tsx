'use client'

// Escolha do que vai no papel: busca a peça, marca categoria inteira ou item
// por item. O documento (#tabela-pdf) fica fora da tela e só aparece na
// impressão — o print do navegador é o PDF (o app não carrega lib de PDF).
import { useMemo, useState } from 'react'

export type ItemPdf = { id: string; nome: string; codigo: string; categoria: string; preco: number; minimo: number }

const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const MAX_RESULTADOS = 200

export function TabelaPdfClient({ tabela, vigencia, hoje, itens, clienteInicial, condicaoInicial }: {
  tabela: string
  vigencia: string
  hoje: string
  itens: ItemPdf[]
  clienteInicial: string
  condicaoInicial: string
}) {
  const [busca, setBusca] = useState('')
  const [cliente, setCliente] = useState(clienteInicial)
  const [condicao, setCondicao] = useState(condicaoInicial)
  const [sel, setSel] = useState<Set<string>>(new Set())

  // Categorias com contagem: marcar "FRONTAL" manda as 1.150 frontais de uma vez.
  const categorias = useMemo(() => {
    const m = new Map<string, string[]>()
    for (const i of itens) {
      const atual = m.get(i.categoria) ?? []
      atual.push(i.id)
      m.set(i.categoria, atual)
    }
    return [...m.entries()].map(([categoria, ids]) => ({ categoria, ids })).sort((a, b) => b.ids.length - a.ids.length)
  }, [itens])

  const termo = semAcento(busca.trim())
  const resultados = useMemo(() => {
    if (termo.length < 2) return []
    return itens.filter((i) => semAcento(i.nome).includes(termo) || i.codigo.toLowerCase().includes(termo))
  }, [itens, termo])
  const mostrados = resultados.slice(0, MAX_RESULTADOS)

  const marcados = useMemo(() => itens.filter((i) => sel.has(i.id)), [itens, sel])
  const grupos = useMemo(() => {
    const m = new Map<string, ItemPdf[]>()
    for (const i of [...marcados].sort((a, b) => a.categoria.localeCompare(b.categoria, 'pt-BR') || a.nome.localeCompare(b.nome, 'pt-BR'))) {
      const atual = m.get(i.categoria) ?? []
      atual.push(i)
      m.set(i.categoria, atual)
    }
    return [...m.entries()]
  }, [marcados])

  const alternar = (id: string) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })
  const alternarCategoria = (ids: string[]) => setSel((s) => {
    const n = new Set(s)
    const todos = ids.every((id) => n.has(id))
    ids.forEach((id) => (todos ? n.delete(id) : n.add(id)))
    return n
  })
  const marcarResultados = () => setSel((s) => new Set([...s, ...resultados.map((i) => i.id)]))

  const resumo = grupos.length
    ? grupos.map(([c, l]) => `${c} (${l.length})`).join(' · ')
    : 'nenhum item marcado'

  return (
    <>
      {/* ---- montagem (não sai no papel) ---- */}
      <div className="space-y-4 print:hidden">
        <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-semibold text-gray-800">Tabela em PDF para o cliente</h2>
              <p className="text-xs text-gray-500">{tabela} · {itens.length} peças na tabela · marque o que o cliente leva</p>
            </div>
            <div className="flex items-center gap-2">
              <button onClick={() => window.print()} disabled={!marcados.length}
                className="rounded-lg bg-[#F47920] px-4 py-2 text-sm font-semibold text-white hover:brightness-95 disabled:opacity-50 transition">
                ⬇️ Salvar em PDF / Imprimir
              </button>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-gray-700">Nome do cliente (entra no aviso de uso exclusivo)</label>
              <input value={cliente} onChange={(e) => setCliente(e.target.value)} placeholder="Ex: ALANCELL PECAS" className="field" />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-gray-700">Condição combinada (opcional)</label>
              <input value={condicao} onChange={(e) => setCondicao(e.target.value)} placeholder="Ex: 30 dias no boleto" className="field" />
            </div>
          </div>

          {/* categorias: um clique manda o grupo inteiro */}
          <div>
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-400">Mandar por categoria</div>
            <div className="flex flex-wrap gap-2">
              {categorias.map(({ categoria, ids }) => {
                const todos = ids.every((id) => sel.has(id))
                const parte = !todos && ids.some((id) => sel.has(id))
                return (
                  <button key={categoria} onClick={() => alternarCategoria(ids)}
                    className={`rounded-full border px-3 py-1.5 text-sm font-medium transition ${
                      todos ? 'border-[#1B6CA8] bg-[#1B6CA8] text-white'
                        : parte ? 'border-[#1B6CA8] bg-blue-50 text-[#1B6CA8]'
                          : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'}`}>
                    {todos ? '✓ ' : parte ? '+ ' : ''}{categoria} <span className={`text-xs ${todos ? 'opacity-80' : 'text-gray-400'}`}>{ids.length}</span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* busca: achar uma peça específica e marcar só ela */}
          <div>
            <label className="mb-1.5 block text-sm font-medium text-gray-700">Procurar peça (nome ou código)</label>
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Ex: tela s10, frontal a20, 12345" className="field" />
            {termo.length >= 2 && (
              <div className="mt-2 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500">
                  <span>{resultados.length} peça(s) encontrada(s){resultados.length > MAX_RESULTADOS ? ` · mostrando as ${MAX_RESULTADOS} primeiras` : ''}</span>
                  {resultados.length > 0 && (
                    <button onClick={marcarResultados} className="rounded-lg border border-gray-200 px-2.5 py-1 text-xs font-medium text-gray-600 hover:bg-gray-50 transition">
                      Marcar os {resultados.length} resultados
                    </button>
                  )}
                </div>
                <div className="max-h-80 overflow-auto rounded-xl border border-gray-200 divide-y divide-gray-100">
                  {mostrados.map((i) => (
                    <label key={i.id} className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-blue-50/60">
                      <input type="checkbox" checked={sel.has(i.id)} onChange={() => alternar(i.id)} className="h-4 w-4 rounded border-gray-300 text-[#1B6CA8]" />
                      <span className="w-16 shrink-0 truncate text-xs tabular-nums text-gray-400">{i.codigo || '—'}</span>
                      <span className="flex-1 text-gray-700">{i.nome}</span>
                      <span className="w-20 shrink-0 text-right text-xs text-gray-400">{i.categoria}</span>
                      <span className="w-24 shrink-0 text-right font-semibold tabular-nums text-gray-800">{brl(i.preco)}</span>
                    </label>
                  ))}
                  {!mostrados.length && <div className="px-3 py-6 text-center text-sm text-gray-400">Nenhuma peça com esse nome ou código.</div>}
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 rounded-xl bg-gray-50 px-3 py-2">
            <span className="text-sm font-semibold text-gray-700">{marcados.length} item(ns) marcado(s)</span>
            <span className="flex-1 truncate text-xs text-gray-500">{resumo}</span>
            {marcados.length > 0 && (
              <button onClick={() => setSel(new Set())} className="rounded-lg px-2.5 py-1 text-xs font-medium text-red-500 hover:bg-red-50 transition">Limpar marcação</button>
            )}
          </div>
        </div>
      </div>

      {/* ---- papel ---- */}
      <style dangerouslySetInnerHTML={{ __html: cssPapel() }} />
      <div id="tabela-pdf">
        <header className="mb-4 flex items-center gap-3.5 border-b-[3px] border-[#1B6CA8] pb-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-transparent.png" alt="TecnoCell" className="h-[46px]" />
          <div className="flex-1">
            <h1 className="m-0 text-[17px] font-bold tracking-wide text-[#1B6CA8]">TABELA DE PREÇOS</h1>
            <div className="text-[10px] text-gray-500">{grupos.map(([c]) => c).join(' · ') || 'Peças para reposição'}</div>
          </div>
        </header>

        <div className="mb-1.5 flex flex-wrap gap-x-5 gap-y-1 border-l-4 border-[#F47920] bg-[#F5F5F5] px-2.5 py-2 text-[10.5px]">
          <div><b className="text-[#1B6CA8]">Cliente:</b> {cliente.trim() || '—'}</div>
          <div><b className="text-[#1B6CA8]">Tabela:</b> {tabela}</div>
          <div><b className="text-[#1B6CA8]">Vigência:</b> {vigencia}</div>
          <div><b className="text-[#1B6CA8]">Data:</b> {hoje}</div>
          {condicao.trim() && <div><b className="text-[#1B6CA8]">Condição:</b> {condicao.trim()}</div>}
        </div>

        {/* O cliente leva este papel para casa: aviso de preço mutável e o
            "uso exclusivo" ficam na cara, não em letra miúda no rodapé. */}
        <div className="mb-4 border border-[#F47920] bg-[#FFF7EE] px-2.5 py-2 text-[10px] leading-[1.4] text-gray-800">
          <div>
            ⚠️ <b>Os valores desta tabela podem ser alterados sem aviso prévio.</b> O preço válido é o do dia da compra.
          </div>
          <div className="mt-0.5">
            🔒 <b>Uso exclusivo de:</b>{' '}
            {cliente.trim() ? <b className="text-[#1B6CA8]">{cliente.trim()}</b> : 'cliente destinatário desta tabela'} — não é tabela de divulgação.
          </div>
        </div>

        {grupos.map(([categoria, lista]) => (
          <section key={categoria} className="mb-3">
            <h2 className="mb-1.5 flex justify-between rounded-[3px] bg-[#1B6CA8] px-2.5 py-1 text-[12.5px] font-bold text-white">
              <span>{categoria}</span>
              <span className="text-[10px] font-normal opacity-85">{lista.length} itens</span>
            </h2>
            <table className="w-full border-collapse text-[10.5px]">
              <thead>
                <tr>
                  <th className="w-[70px] border-b-[1.5px] border-[#1B6CA8] px-1.5 py-1 text-left text-[9px] font-semibold uppercase tracking-wide text-[#1B6CA8]">Código</th>
                  <th className="border-b-[1.5px] border-[#1B6CA8] px-1.5 py-1 text-left text-[9px] font-semibold uppercase tracking-wide text-[#1B6CA8]">Produto</th>
                  <th className="w-[90px] border-b-[1.5px] border-[#1B6CA8] px-1.5 py-1 text-right text-[9px] font-semibold uppercase tracking-wide text-[#1B6CA8]">Preço</th>
                </tr>
              </thead>
              <tbody>
                {lista.map((i) => (
                  <tr key={i.id} className="even:bg-[#fafafa]">
                    <td className="border-b border-gray-200 px-1.5 py-[3.5px] tabular-nums text-gray-500">{i.codigo || '—'}</td>
                    <td className="border-b border-gray-200 px-1.5 py-[3.5px]">
                      {i.nome}
                      {i.minimo > 1 && <span className="text-[9px] text-gray-500"> · a partir de {i.minimo} un.</span>}
                    </td>
                    <td className="border-b border-gray-200 px-1.5 py-[3.5px] text-right font-semibold tabular-nums text-gray-900">{brl(i.preco)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ))}

        <footer className="mt-4 border-t border-gray-200 pt-1.5 text-[8.5px] text-gray-500">
          <div className="flex justify-between">
            <div><b className="text-[#1B6CA8]">TecnoCell</b> · IGTFRANCA COMERCIO E SERVICO LTDA · CNPJ 39.682.023/0001-69</div>
            <div>Rua Dezesseis de Março, 336 — Centro · Petrópolis/RJ</div>
          </div>
        </footer>
      </div>
    </>
  )
}

// Fora da tela até imprimir. A casca do painel (menu, topo, altura de tela)
// cortaria o papel na 1ª folha se continuasse no caminho — mesmo padrão da
// ficha de pedido em pedidos-app/imprimir.
function cssPapel() {
  return `
    #tabela-pdf { display: none; }
    @page { size: A4; margin: 12mm 10mm; }
    @media print {
      body *:not(:has(#tabela-pdf)):not(#tabela-pdf):not(#tabela-pdf *) { display: none !important; }
      body, body *:has(#tabela-pdf) { display: block !important; position: static !important; transform: none !important; overflow: visible !important; height: auto !important; max-height: none !important; min-height: 0 !important; width: auto !important; min-width: 0 !important; margin: 0 !important; padding: 0 !important; background: white !important; }
      #tabela-pdf { display: block !important; width: 100% !important; font-family: "Segoe UI", Inter, system-ui, sans-serif; color: #374151; font-size: 10.5px; line-height: 1.3; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      thead { display: table-header-group; }
      tr { break-inside: avoid; }
      section, h2 { break-inside: avoid; }
    }`
}
