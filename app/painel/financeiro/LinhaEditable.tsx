'use client'

import { useState } from 'react'
import { editarLancamentoInline } from './actions'
import { formatBRL, rotuloForma } from '@/lib/utils'
import { TODAS_CATEGORIAS } from '@/lib/financeiro-setores'
import { CATEGORIAS_SO_RECEITA } from '@/lib/validacao-lancamento'
import { Badge } from '@/components/ui/badge'
import Link from 'next/link'
import { marcarPago, desfazerPagamento, deletarLancamento, mandarPixDoDiaParaTitulo } from './actions'
import { BotaoExcluir } from '@/components/ui/botao-excluir'

// Linha da tabela do Financeiro com EDIÇÃO INLINE: valor, forma, vencimento e
// categoria são campos editáveis direto (botão Salvar grava). O resto (marcar pago,
// desfazer, editar completo, excluir) continua como antes.
export function LinhaEditable({
  lanc,
  comprovanteUrl,
  desfazerInfo,
  formasOpc,
  filtroBase,
  pixVersao,
  podeTrocarPix,
}: {
  lanc: {
    id: string
    descricao: string | null
    valor: number | null
    tipo: string
    status: string | null
    data_vencimento: string | null
    forma_pagamento: string | null
    pessoa_nome: string | null
    pessoa_id?: string | null
    categoria: string | null
    subcategoria?: string | null
  }
  comprovanteUrl: string | null
  // Quantas baixas o "Desfazer" vai apagar e quanto de dinheiro sai do caixa. null =
  // baixa sem movimento ligado (feita antes do vínculo) — aí o botão fica desabilitado.
  desfazerInfo?: { qtd: number; valor: number } | null
  formasOpc: string[]
  // Filtros atuais em formato de query string. Com isso o nome da pessoa vira um
  // link: um clique isola aquele cliente/fornecedor sem digitar nada, sem perder
  // os outros filtros. (string, não função: Server Component não passa função
  // para Client Component.)
  filtroBase?: string
  // Versão do "PIX do dia" da loja desta linha quando a tela abriu. Sem ela, o
  // servidor recusa e manda recarregar: apontar o PIX para este título desfaria
  // uma troca feita por outra pessoa nesse meio-tempo.
  pixVersao?: string
  // Só quem tem a permissão `pix_do_dia` (master e quem o dono liberar) vê o botão.
  podeTrocarPix?: boolean
}) {
  const [valor, setValor] = useState((lanc.valor ?? 0).toFixed(2))
  const [forma, setForma] = useState(lanc.forma_pagamento ?? '')
  const [venc, setVenc] = useState(lanc.data_vencimento?.slice(0, 10) ?? '')
  const [cat, setCat] = useState(lanc.categoria ?? '')
  const [salvando, setSalvando] = useState(false)
  const [msg, setMsg] = useState('')
  const [msgPix, setMsgPix] = useState('')

  // Aponta o "PIX do dia" da loja para ESTE título: o bot passa a mandar a chave do
  // fornecedor desta conta e o dinheiro abate esta dívida.
  async function mandarPixDia() {
    setMsgPix('apontando...')
    const r = await mandarPixDoDiaParaTitulo(lanc.id, pixVersao ?? '')
    setMsgPix(r.ok
      ? `PIX do dia apontado para esta conta${r.antes ? ` (antes: ${r.antes})` : ''}`
      : (r.erro ?? 'não deu para apontar'))
  }

  async function salvar() {
    setSalvando(true); setMsg('')
    try {
      const fd = new FormData()
      fd.set('valor', valor)
      fd.set('data_vencimento', venc)
      fd.set('forma_pagamento', forma)
      fd.set('categoria', cat)
      const r = await editarLancamentoInline(lanc.id, fd)
      setMsg(r.ok ? '✓' : '✗ ' + (r.erro ?? ''))
    } catch {
      setMsg('✗ erro')
    } finally {
      setSalvando(false)
    }
  }

  // Link para "só desta pessoa", mantendo os filtros que já estão aplicados.
  const linkDaPessoa = (nome: string) => {
    const sp = new URLSearchParams(filtroBase ?? '')
    sp.set('pessoa', nome)
    sp.delete('pagina')
    return '/painel/financeiro?' + sp.toString()
  }

  const pago = (lanc.status ?? '').toLowerCase().includes('pago')
  const inputCls = 'w-full rounded-lg border border-gray-200 px-2 py-1 text-xs text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-400'

  return (
    <tr className="hover:bg-blue-50/60 transition">
      <td className="px-4 py-3 text-sm text-gray-800">
        {lanc.descricao || '—'}
        {comprovanteUrl && (
          <a href={comprovanteUrl} target="_blank" rel="noreferrer" className="ml-1.5 text-blue-600 underline" title="Ver comprovante">📎</a>
        )}
      </td>
      <td className="px-4 py-3 text-sm text-gray-500">
        {lanc.pessoa_nome
          ? <Link href={linkDaPessoa(lanc.pessoa_nome)} title="Ver só desta pessoa" className="text-gray-600 underline decoration-dotted underline-offset-2 hover:text-blue-700">{lanc.pessoa_nome}</Link>
          : '—'}
      </td>
      <td className="px-4 py-3">
        <input type="date" value={venc} onChange={(e) => setVenc(e.target.value)} className={inputCls} />
      </td>
      <td className="px-4 py-3">
        <input value={rotuloForma(forma)} onChange={(e) => setForma(e.target.value)} list="formas-lista" placeholder="Pix, conta…" className={inputCls} title={forma} />
      </td>
      <td className="px-4 py-3">
        <input value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" className={inputCls + ' text-right font-bold'} />
      </td>
      <td className="px-4 py-3 text-center">
        <Badge variant={lanc.tipo === 'receber' ? 'success' : 'danger'}>{lanc.tipo === 'receber' ? 'Receber' : 'Pagar'}</Badge>
      </td>
      <td className="px-4 py-3 text-center">
        <Badge variant={pago ? 'success' : 'warning'}>{lanc.status || 'Pendente'}</Badge>
      </td>
      <td className="px-4 py-3">
        {/* Lista fechada (25/11/2026): categoria livre virava classificação inventada.
            O valor antigo da linha continua visível e salvável sem trocar nada. */}
        <select value={cat} onChange={(e) => setCat(e.target.value)} className={inputCls} title="Categoria do lançamento">
          <option value="">—</option>
          {cat && !TODAS_CATEGORIAS.includes(cat) && <option value={cat}>{cat} (atual)</option>}
          {TODAS_CATEGORIAS
            // Categoria de venda numa conta a pagar foi o que virou despesa da loja
            // (caso do WF CELL, outubro/2026). O servidor recusa; aqui nem oferece.
            .filter((c) => lanc.tipo === 'receber' || !CATEGORIAS_SO_RECEITA.includes(c))
            .map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        {lanc.subcategoria && <p className="mt-0.5 pl-1 text-[11px] text-gray-400">› {lanc.subcategoria}</p>}
      </td>
      <td className="px-4 py-3 text-center">
        <div className="flex items-center justify-center gap-1">
          <button
            type="button"
            onClick={salvar}
            disabled={salvando}
            className="rounded-lg px-2.5 py-1 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 transition"
            title="Salvar alterações desta linha"
          >
            {salvando ? '…' : 'Salvar'}
          </button>
          {msg && <span className="text-xs text-gray-500" title={msg}>{msg}</span>}
          {!pago && (
            <form action={marcarPago.bind(null, lanc.id)} className="flex items-center gap-1">
              {/* Volta para a MESMA tela filtrada e mostra a confirmação (msg). Sem
                  isso a página voltava sem aviso e a baixa parecia "não gravada" —
                  a pessoa clicava de novo e vinha "já estava pago". */}
              <input type="hidden" name="_voltar" value={'/painel/financeiro' + (filtroBase ? '?' + filtroBase : '')} />
              <input name="forma_pagamento" required list="formas-lista" defaultValue={lanc.forma_pagamento ?? ''} placeholder="Forma…" title="Como foi pago (dinheiro, PIX…). Obrigatório para dar baixa."
                className="max-w-[7rem] rounded-lg border border-gray-200 px-1.5 py-1 text-xs text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-400" />
              {/* Saiu da gaveta: DESMARCADO por padrão — na operação do dono o
                  pagamento em dinheiro sai do dinheiro guardado (envelope/cofre),
                  nunca da gaveta. A gaveta só perde dinheiro por devolução. */}
              {lanc.tipo === 'pagar' && (
                <label className="flex items-center gap-1 text-[11px] text-gray-500" title="Deixe DESMARCADO: o pagamento saiu do dinheiro guardado (envelope/cofre) ou do banco, e não da gaveta. Marque só se a cédula saiu literalmente do caixa aberto.">
                  <input type="checkbox" name="saiu_gaveta" value="1" className="h-3 w-3 accent-emerald-600" />
                  gaveta
                </label>
              )}
              <button type="submit" title="Marcar como pago e dar baixa" className="rounded-lg px-2.5 py-1 text-xs font-medium text-green-600 hover:bg-green-50 transition">Marcar pago</button>
            </form>
          )}
          {/* Desfazer aparece SEMPRE que a linha está paga, para a coluna Ações não
              mudar de formato de linha para linha. Vale para baixa do Financeiro e para
              a do PDV (F9): as duas gravam movimento no caixa ligado ao lançamento, e é
              esse movimento que o desfazer apaga junto (senão a gaveta ficaria errada).
              Linha baixada antes do vínculo existir não tem movimento ligado — aí o
              botão fica desabilitado e explica. O Desfazer apaga TODAS as baixas do
              lançamento, então a confirmação mostra a quantidade e o valor antes. */}
          {pago && (lanc.tipo === 'pagar' || desfazerInfo) && (
            <form action={desfazerPagamento.bind(null, lanc.id)}
              onSubmit={(e) => {
                const q = desfazerInfo?.qtd ?? 0
                const v = desfazerInfo?.valor ?? 0
                const msg = q > 0
                  ? `Desfazer esta baixa? Vai desfazer ${q} baixa${q > 1 ? 's' : ''} deste lançamento — ${formatBRL(v)}. O dinheiro sai do caixa e o lançamento volta para pendente. Só no mesmo dia.`
                  : `Desfazer a baixa de ${formatBRL(lanc.valor ?? 0)}? O lançamento volta para pendente. Só no mesmo dia.`
                if (!window.confirm(msg)) e.preventDefault()
              }}>
              <button type="submit" title="Desfazer a baixa: o lançamento volta para pendente e o dinheiro sai do caixa. Só no mesmo dia." className="rounded-lg px-2.5 py-1 text-xs font-medium text-amber-600 hover:bg-amber-50 transition">Desfazer</button>
            </form>
          )}
          {pago && lanc.tipo !== 'pagar' && !desfazerInfo && (
            <button type="button" disabled
              title="Esta baixa não tem movimento de caixa ligado a ela (foi feita antes de o sistema passar a ligar). Desfazer por aqui deixaria a gaveta errada — fale com o dono."
              className="rounded-lg px-2.5 py-1 text-xs font-medium text-gray-300 cursor-not-allowed">Desfazer</button>
          )}
          {/* Só em conta a pagar pendente com fornecedor: é o caminho de pagar a
              obrigação pelo título, em vez de escolher fornecedor numa lista. */}
          {!pago && lanc.tipo === 'pagar' && lanc.pessoa_id && podeTrocarPix && (
            <button
              type="button"
              onClick={mandarPixDia}
              title="O bot do WhatsApp passa a mandar a chave PIX deste fornecedor: o dinheiro do dia abate esta conta."
              className="rounded-lg px-2.5 py-1 text-xs font-medium text-[#1B6CA8] hover:bg-blue-50 transition"
            >
              PIX do dia para esta conta
            </button>
          )}
          {msgPix && <span className="text-[11px] text-gray-500">{msgPix}</span>}
          <Link href={`/painel/financeiro/${lanc.id}/editar`} title="Abrir a edição completa" className="rounded-lg px-2.5 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50 transition">Editar</Link>
          <BotaoExcluir action={deletarLancamento.bind(null, lanc.id)} mensagem="Excluir este lançamento?" />
        </div>
      </td>
    </tr>
  )
}
