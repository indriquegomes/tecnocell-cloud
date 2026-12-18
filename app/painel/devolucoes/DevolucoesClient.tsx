'use client'

import { IconPlus } from '@/components/icons'
import { Spinner } from '@/components/Spinner'
import { MOTIVOS_DEVOLUCAO, motivoDevolucao } from '@/lib/motivos'
import { mensagemDevolucao, whatsappDevolucao } from '@/lib/mensagem-devolucao'
import { ResumoMotivos } from '@/components/ResumoMotivos'
import { useState, useEffect, useRef, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import {
  buscarVendasRecentes, buscarVendaParaDevolucao, registrarDevolucao, buscarItensDevolucao,
  type VendaParaDevolucao, type VendaResumo,
} from './actions'
import { formatBRL, diaSP, hojeSP } from '@/lib/utils'

const supabaseBrowser = createClient()
const fmt = formatBRL
const fmtDt = (s: string) => {
  const d = new Date(s)
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', timeZone: 'America/Sao_Paulo' })
    + ' · ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })
}

// ── Tipos ─────────────────────────────────────────────────────────────────────
export interface ItemDevolucaoLinha {
  item_id: string
  devolucao_id: string
  venda_id: string | null
  /** número da venda no app (#16337) — o que a pessoa usa para achar a venda */
  venda_numero?: number | null
  created_at: string
  pessoa_nome: string | null
  operador: string | null
  produto_nome: string
  quantidade: number
  preco_unit: number
  total_item: number
  tipo_credito: string
  motivo: string | null
  motivo_tipo: string | null
  status_produto?: string
  loja: string
  /**
   * Conta a pagar que nasceu quando o crédito foi cancelado porque a cliente quis
   * dinheiro. Sem isto a linha diz só "Crédito conta" e esconde que virou PIX a pagar.
   */
  estorno?: { status: string; valor: number } | null
}

// ── Constantes ────────────────────────────────────────────────────────────────
// Rótulo enxuto e claro do destino da peça (pedido de: "OK-VENDA / TROCA-SAÍDA").
// A explicação completa fica no texto de ajuda logo abaixo da tabela.
const STATUS_PRODUTO = [
  { key: 'ok',     label: 'OK · Venda',    cor: 'bg-green-50 text-green-700 border-green-200' },
  { key: 'troca',  label: 'Troca · Saída', cor: 'bg-yellow-50 text-yellow-700 border-yellow-200' },
  // Peça que voltou quebrada (cliente quebrou, peça perdida). NÃO volta para o estoque
  // vendável — é o status que faltava: sem ele, quem recebia peça quebrada marcava "OK"
  // (o padrão) e a peça ia parar na prateleira para ser vendida de novo.
  { key: 'avaria', label: 'Avaria · não vende', cor: 'bg-red-50 text-red-700 border-red-200' },
]
// rótulo dos status antigos (defeito/avaria) que ainda existam no histórico
const LABEL_ANTIGO: Record<string, string> = { defeito: 'Defeito', avaria: 'Avaria', troca: 'Troca · Saída', ok: 'OK · Venda' }
const statusCor = (s?: string) =>
  STATUS_PRODUTO.find(x => x.key === (s ?? 'ok'))?.cor
  ?? (s === 'ok' ? 'bg-green-50 text-green-700 border-green-200' : 'bg-yellow-50 text-yellow-700 border-yellow-200')
const statusLabel = (s?: string) =>
  STATUS_PRODUTO.find(x => x.key === (s ?? 'ok'))?.label ?? LABEL_ANTIGO[s ?? 'ok'] ?? (s ?? 'OK')

const CREDITO_LABEL: Record<string, string> = {
  credito_conta: 'Crédito conta', dinheiro: 'Dinheiro', pix: 'PIX da loja',
  debito: 'Débito', credito: 'Crédito',
  cancelamento_fiado: 'Cancelou fiado', sem_reembolso: 'Sem reembolso',
  fora_do_app: 'PIX de conta pessoal',
  misto: 'Misto',   // reembolso dividido em várias formas
}
const CREDITO_COR: Record<string, string> = {
  credito_conta: 'bg-green-50 text-green-700 border-green-200',
  dinheiro: 'bg-blue-50 text-blue-700 border-blue-200',
  pix: 'bg-cyan-50 text-cyan-700 border-cyan-200',
  debito: 'bg-purple-50 text-purple-700 border-purple-200',
  credito: 'bg-purple-50 text-purple-700 border-purple-200',
  cancelamento_fiado: 'bg-orange-50 text-orange-700 border-orange-200',
  sem_reembolso: 'bg-gray-100 text-gray-500 border-gray-200',
  fora_do_app: 'bg-slate-100 text-slate-700 border-slate-200',
  misto: 'bg-indigo-50 text-indigo-700 border-indigo-200',
}
const CREDITO_OPTS = [
  // rótulo bate com o resto do sistema (F9, Vales-Crédito) — mesmo mecanismo
  // (creditos_clientes tipo='credito'), só o nome aqui era diferente e
  // confundia quem procurava "Vale" na lista (achado pelo dono 28/08).
  { key: 'credito_conta', label: 'Vale Crédito (conta do cliente)', icon: '🎟️', destaque: true },
  { key: 'dinheiro',      label: 'Dinheiro',          icon: '💵' },
  // PIX da loja = sai da conta PagBank (a conta única). É o caminho normal.
  { key: 'pix',           label: 'PIX da loja',        icon: '💠' },
  { key: 'debito',        label: 'Débito',            icon: '💳' },
  { key: 'credito',       label: 'Crédito',           icon: '💳' },
  { key: 'sem_reembolso', label: 'Sem reembolso',     icon: '—'  },
]

type Step = 'buscar' | 'itens' | 'confirmar'

// ── Componente principal ───────────────────────────────────────────────────────
export function DevolucoesClient({
  linhas, lojas, filtros, vendaInicial = null, contas = [], totais, limitado = false,
  contaSugeridaPorLoja = {},
}: {
  linhas: ItemDevolucaoLinha[]
  lojas: string[]
  filtros: { de: string; ate: string; q: string; loja: string }
  /** Totais do PERÍODO INTEIRO, calculados no servidor (a lista pode vir resumida). */
  totais?: { devolucoes: number; itens: number; valor: number }
  /** true = a lista traz só as devoluções mais recentes; os cards seguem sendo do período todo. */
  limitado?: boolean
  /** ?venda=<id> — veio do botão "Devolver produto" no detalhe da venda: já abre nela. */
  vendaInicial?: string | null
  /** contas de banco — de qual sai o reembolso em PIX/cartão (dinheiro sai da gaveta) */
  contas?: { id: string; nome: string; loja: string | null }[]
  /** Conta certa por loja e por tipo de reembolso, resolvida no servidor pela mesma
      regra do dinheiro (rota forma/loja). Sem isso, o chute era pelo NOME da conta
      e comprava a conta de cartão num reembolso em PIX. */
  contaSugeridaPorLoja?: Record<string, { pix?: string; debito?: string; credito?: string }>
}) {
  const router = useRouter()

  // ── busca/filtros ──────────────────────────────────────────────────────────
  const [busca, setBusca] = useState(filtros.q)
  const [filtroDe, setFiltroDe] = useState(filtros.de)
  const [filtroAte, setFiltroAte] = useState(filtros.ate)
  const [filtroLoja, setFiltroLoja] = useState(filtros.loja)   // servidor (loja vem do banco)
  const [filtroVendedor, setFiltroVendedor] = useState('')     // local, instantâneo
  const [mostrarFiltros, setMostrarFiltros] = useState(false)
  const [filtroMotivo, setFiltroMotivo] = useState<string | null>(null)

  // vendedores que aparecem nas devoluções carregadas (pra o dropdown local)
  const vendedores = useMemo(
    () => [...new Set(linhas.map(l => l.operador).filter(Boolean))].sort() as string[],
    [linhas],
  )

  // Conta por DEVOLUÇÃO (não por item): 3 peças numa devolução são UM motivo, não três.
  const contagemMotivos = useMemo(() => {
    const vistas = new Set<string>()
    const acc: Record<string, { n: number; valor: number }> = {}
    for (const l of linhas) {
      const k = l.motivo_tipo ?? '__sem__'
      acc[k] ??= { n: 0, valor: 0 }
      acc[k].valor += l.total_item
      if (!vistas.has(l.devolucao_id)) { vistas.add(l.devolucao_id); acc[k].n += 1 }
    }
    return acc
  }, [linhas])

  const linhasFiltradas = useMemo(() => {
    let out = linhas
    if (filtroMotivo) out = out.filter(l => (l.motivo_tipo ?? '__sem__') === filtroMotivo)
    if (filtroVendedor) out = out.filter(l => l.operador === filtroVendedor)
    if (!busca.trim()) return out
    const b = busca.toLowerCase()
    return out.filter(l =>
      l.produto_nome.toLowerCase().includes(b) ||
      l.pessoa_nome?.toLowerCase().includes(b) ||
      l.venda_id?.toLowerCase().includes(b) ||
      (l.venda_numero != null && String(l.venda_numero).includes(b)) ||
      l.operador?.toLowerCase().includes(b) ||
      l.motivo?.toLowerCase().includes(b) ||
      motivoDevolucao(l.motivo_tipo)?.label.toLowerCase().includes(b)
    )
  }, [linhas, busca, filtroMotivo, filtroVendedor])

  // Cards: com a lista resumida, o número do card é o do PERÍODO (vem do servidor);
  // filtrando por vendedor/motivo/busca na tela, ele passa a refletir o que está à
  // vista. Assim o card nunca mente sobre o período nem sobre o filtro.
  const filtrandoNaTela = !!(busca.trim() || filtroMotivo || filtroVendedor)
  const usarTotaisDoServidor = limitado && !filtrandoNaTela && !!totais
  const nDevolucoes = usarTotaisDoServidor ? totais!.devolucoes : new Set(linhasFiltradas.map(l => l.devolucao_id)).size
  const totalItens  = usarTotaisDoServidor ? totais!.itens      : linhasFiltradas.reduce((s, l) => s + l.quantidade, 0)
  const totalValor  = usarTotaisDoServidor ? totais!.valor      : linhasFiltradas.reduce((s, l) => s + l.total_item, 0)

  const aplicarFiltros = () => {
    const p = new URLSearchParams({ de: filtroDe, ate: filtroAte, q: busca })
    if (filtroLoja) p.set('loja', filtroLoja)
    router.push(`/painel/devolucoes?${p}`)
  }

  // ── modal nova devolução ───────────────────────────────────────────────────
  const [open, setOpen] = useState(false)
  const [step, setStep] = useState<Step>('buscar')
  const [buscaVenda, setBuscaVenda] = useState('')
  const [vendas, setVendas] = useState<VendaResumo[]>([])
  const [carregandoBusca, setCarregandoBusca] = useState(false)
  const [venda, setVenda] = useState<VendaParaDevolucao | null>(null)
  // Confirmação manual quando existe outra venda igual da mesma cliente (venda gêmea).
  const [confirmouGemea, setConfirmouGemea] = useState(false)
  const [carregandoVenda, setCarregandoVenda] = useState(false)
  const [itens, setItens] = useState<Map<string, number>>(new Map())
  const [statusProduto, setStatusProduto] = useState<Map<string, string>>(new Map())
  const [seriesSel, setSeriesSel] = useState<Map<string, string[]>>(new Map())  // produto_id → IMEIs escolhidos p/ devolver
  const [motivo, setMotivo] = useState('')
  const [motivoTipo, setMotivoTipo] = useState('')   // motivo FECHADO (o texto livre virou detalhe)
  // Peça com defeito que não volta pra loja: vai pro fornecedor (troca/garantia).
  // Marcando aqui, a linha nasce sozinha em Estoque → Trocas e a peça sai do estoque.
  const [vaiFornecedor, setVaiFornecedor] = useState(false)
  const [tipoCredito, setTipoCredito] = useState('dinheiro')
  // Reembolso MISTO: devolver parte em dinheiro, parte em PIX, parte como crédito.
  // Fora do modo misto tudo segue como antes (uma forma só, `tipoCredito`).
  const [modoMistoReemb, setModoMistoReemb] = useState(false)
  const [linhasReemb, setLinhasReemb] = useState<{ tipo: string; valor: string; contaId: string }[]>([])
  const [confirmouReembolso, setConfirmouReembolso] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')
  // Senha do dono: quando a devolução fura uma regra de dinheiro, a tela vira
  // "modo liberar" e mostra o campo. Só manda a senha pro servidor nesse modo
  // (senha digitada em devolução que NÃO furou regra seria recusada à toa).
  const [podeSenha, setPodeSenha] = useState(false)
  const [senha, setSenha] = useState('')
  const [sucesso, setSucesso] = useState<{ mensagem: string | null; whatsapp: string | null; aviso?: string | null; avisoErro?: boolean } | null>(null)

  // reseta o "confirmei" sempre que a forma de reembolso muda
  useEffect(() => { setConfirmouReembolso(false); setPodeSenha(false); setSenha('') }, [tipoCredito, modoMistoReemb, linhasReemb])

  // ── modal detalhe ──────────────────────────────────────────────────────────
  const [detalhe, setDetalhe] = useState<{
    devId: string; created_at: string; pessoa_nome: string | null
    tipo_credito: string; motivo: string | null
    itens: { nome: string; quantidade: number; preco_unitario: number; total_item: number; status_produto: string }[]
  } | null>(null)
  const [carregandoDetalhe, setCarregandoDetalhe] = useState(false)

  const buscaRef = useRef<HTMLInputElement>(null)

  const authToken = async () => {
    const { data } = await supabaseBrowser.auth.getSession()
    return data.session?.access_token ?? ''
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { fechar(); setDetalhe(null) } }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    if (open && step === 'buscar') setTimeout(() => buscaRef.current?.focus(), 50)
  }, [open, step])

  const fechar = () => {
    setOpen(false); setStep('buscar'); setBuscaVenda(''); setVendas([])
    setVenda(null); setItens(new Map()); setStatusProduto(new Map()); setSeriesSel(new Map()); setConfirmouGemea(false)
    setMotivo(''); setMotivoTipo(''); setTipoCredito('dinheiro'); setErro(''); setVaiFornecedor(false)
    setModoMistoReemb(false); setLinhasReemb([]); setPodeSenha(false); setSenha('')
  }

  // Busca da venda: DEBOUNCE (350ms) + "último venceu" (ignora resposta velha) + loading
  // fica ligado até a busca CERTA voltar. Antes disparava a cada tecla (o Next serializa
  // server actions → fila) e o loading desligava na 1ª resposta, mostrando "Nenhuma venda
  // encontrada" antes do resultado certo chegar (reclamação de 28/07).
  const seqBusca = useRef(0)
  useEffect(() => {
    if (!open || step !== 'buscar') return
    const seq = ++seqBusca.current
    setCarregandoBusca(true); setErro('')
    const id = setTimeout(async () => {
      try {
        const t = await authToken()
        if (!t) { if (seq === seqBusca.current) setErro('Sessão expirada.'); return }
        const res = await buscarVendasRecentes(t, buscaVenda)
        if (seq === seqBusca.current) setVendas(res)
      } catch (e) {
        if (seq === seqBusca.current) setErro(e instanceof Error ? e.message : 'Erro ao buscar vendas.')
      } finally {
        if (seq === seqBusca.current) setCarregandoBusca(false)
      }
    }, buscaVenda.trim() ? 350 : 0)   // vazio (abertura) carrega na hora
    return () => clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buscaVenda, open, step])

  const selecionarVenda = async (id: string) => {
    setCarregandoVenda(true); setErro('')
    try {
      const t = await authToken()
      const v = await buscarVendaParaDevolucao(t, id)
      if (!v) { setErro('Venda não encontrada.'); return }
      setVenda(v)
      const m = new Map<string, number>()
      const sp = new Map<string, string>()
      // serializado começa sem nada marcado (operador escolhe os IMEIs); demais, quantidade cheia
      v.itens.forEach((i) => { m.set(i.produto_id, i.series.length > 0 ? 0 : i.quantidade); sp.set(i.produto_id, 'ok') })
      setItens(m); setStatusProduto(sp); setSeriesSel(new Map())
      // Forma do reembolso já vem na regra certa: venda 100% em DINHEIRO de OUTRO dia
      // devolve por PIX (a gaveta daquele dia já foi contada; paga o PagBank). No mesmo
      // dia o padrão continua dinheiro. Antes abria em "dinheiro" e o servidor recusava.
      const pagosDaVenda = v.pagamentos ?? []
      const soDinheiroNaVenda = pagosDaVenda.length > 0 && pagosDaVenda.every((p) => p.tipo === 'dinheiro')
      const vendaEhDeHoje = diaSP(v.created_at) === hojeSP()
      setTipoCredito(soDinheiroNaVenda && !vendaEhDeHoje ? 'pix' : 'dinheiro')
      setStep('itens')
    } catch (e) { setErro(e instanceof Error ? e.message : 'Erro ao carregar venda.') }
    finally { setCarregandoVenda(false) }
  }

  // Veio do botão "Devolver produto" no detalhe da venda (?venda=<id>): já abre nela,
  // sem a operadora ter que procurar a venda de novo.
  const jaAbriu = useRef(false)
  useEffect(() => {
    if (!vendaInicial || jaAbriu.current) return
    jaAbriu.current = true
    setOpen(true)                    // abre o modal de Nova Devolução
    selecionarVenda(vendaInicial)    // e já carrega os itens da venda
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vendaInicial])

  // O desconto da venda é ABATIMENTO DO PEDIDO, não dinheiro que o cliente pagou (17/07).
  // Os itens guardam o preço de tabela; o desconto vive só no total da venda. Devolver pelo
  // preço cheio fazia o desconto virar "reembolso": venda de R$66 com R$18 de desconto e fiado
  // de R$48 devolvia R$48 de abate + R$18 em dinheiro pra quem nunca pagou nada.
  // Por isso o valor devolvido é proporcional ao que a venda REALMENTE custou.
  // Base fixa do rateio do desconto: soma dos itens a preço cheio, ANTES de qualquer
  // devolução parcial. Recomputar a partir de venda.itens quebrava quando a venda já
  // tinha item devolvido (sobrava só o restante e o fator de desconto virava 3x).
  const totalCheio = venda?.total_original ?? 0
  // Base do reembolso = total SEM a taxa de cartão (a taxa é repasse do custo da
  // maquininha, não valor de produto — não se devolve). Ver taxa_cartao na action.
  const fatorDesconto = venda && totalCheio > 0 ? (venda.total - venda.taxa_cartao) / totalCheio : 1
  const totalSelecionado = venda
    ? venda.itens.reduce((s, i) => s + (itens.get(i.produto_id) ?? 0) * i.preco_unitario, 0) * fatorDesconto
    : 0

  // Split da devolução: abate a dívida (fiado) primeiro; o resto foi pago → reembolso
  const abateFiado = venda ? Math.min(totalSelecionado, venda.fiado_restante) : 0
  const reembolso = Math.max(0, totalSelecionado - abateFiado)

  // O tipo da forma na VENDA e o da opção de reembolso têm nomes diferentes
  // (cartao_debito ↔ debito). Sem traduzir, espelhar a venda escolheria uma
  // opção que não existe na lista e a linha vinha vazia.
  const tipoVendaParaReembolso = (t: string) =>
    t === 'cartao_debito' ? 'debito' : t === 'cartao_credito' ? 'credito' : t

  // Sugestão do misto: divide o reembolso entre as formas que PAGARAM a venda,
  // na mesma proporção. Devolução total de venda toda paga → espelho exato.
  // Parcial → cada forma devolve sua fatia. O último absorve o centavo do
  // arredondamento pra soma fechar certinho com o reembolso.
  // Só PIX/cartão precisam de conta (o dinheiro sai da gaveta; crédito vai pro
  // saldo do cliente). Sugere a conta da MESMA loja da devolução — com PIX/TON/
  // PagBank em duas lojas, pegar a primeira da lista erraria metade das vezes.
  const precisaConta = (tipo: string) => tipo === 'pix' || tipo === 'debito' || tipo === 'credito'
  const lojaDaDevolucao = venda ? (linhas.find((l) => l.venda_id === venda.id)?.loja ?? '') : ''
  const contaSugerida = (tipo: string): string => {
    if (!precisaConta(tipo)) return ''
    // 1) conta resolvida no servidor pela regra do dinheiro (rota forma/loja)
    const daRegra = lojaDaDevolucao ? contaSugeridaPorLoja[lojaDaDevolucao]?.[tipo as 'pix' | 'debito' | 'credito'] : ''
    if (daRegra) return daRegra
    // 2) chute antigo pelo NOME da conta, só como último recurso
    const alvo = tipo === 'pix' ? 'pix' : tipo === 'debito' ? 'ton' : 'pagbank'
    const daLoja = contas.filter((c) => !lojaDaDevolucao || c.loja === lojaDaDevolucao)
    const casa = (lista: typeof contas) => lista.find((c) => c.nome.toLowerCase().includes(alvo))
    return (casa(daLoja) ?? daLoja[0] ?? casa(contas) ?? contas[0])?.id ?? ''
  }

  const sugestaoMisto = (): { tipo: string; valor: string; contaId: string }[] => {
    const pagos = venda?.pagamentos ?? []
    const soma = pagos.reduce((s, p) => s + p.valor, 0)
    if (pagos.length === 0 || soma <= 0) return [{ tipo: 'dinheiro', valor: reembolso.toFixed(2).replace('.', ','), contaId: '' }]
    let acumulado = 0
    return pagos.map((p, i) => {
      const ultimo = i === pagos.length - 1
      const v = ultimo
        ? Math.round((reembolso - acumulado) * 100) / 100
        : Math.round((p.valor / soma) * reembolso * 100) / 100
      acumulado += v
      const tipo = tipoVendaParaReembolso(p.tipo)
      return { tipo, valor: v.toFixed(2).replace('.', ','), contaId: contaSugerida(tipo) }
    })
  }

  const somaReemb = Math.round(
    linhasReemb.reduce((s, l) => s + (parseFloat((l.valor || '').replace(',', '.')) || 0), 0) * 100,
  ) / 100
  const faltaReemb = Math.round((reembolso - somaReemb) * 100) / 100

  // Serializado: marca/desmarca IMEIs (quantidade = nº de IMEIs escolhidos)
  const toggleSerie = (produtoId: string, serie: string) => {
    setSeriesSel((prev) => {
      const cur = prev.get(produtoId) ?? []
      const next = cur.includes(serie) ? cur.filter((s) => s !== serie) : [...cur, serie]
      const m = new Map(prev); m.set(produtoId, next)
      setItens((pi) => { const mm = new Map(pi); mm.set(produtoId, next.length); return mm })
      return m
    })
  }
  const marcarTodasSeries = (produtoId: string, disponiveis: string[], marcar: boolean) => {
    setSeriesSel((prev) => { const m = new Map(prev); m.set(produtoId, marcar ? [...disponiveis] : []); return m })
    setItens((pi) => { const mm = new Map(pi); mm.set(produtoId, marcar ? disponiveis.length : 0); return mm })
  }

  const confirmar = async () => {
    if (!venda) return
    setSalvando(true); setErro('')
    try {
      const t = await authToken()
      const itensDev = venda.itens
        .filter((i) => (itens.get(i.produto_id) ?? 0) > 0)
        .map((i) => ({
          ...i,
          quantidade: itens.get(i.produto_id) ?? 0,
          // proporcional ao desconto da venda — o item vale o que foi cobrado, não a tabela
          total_item: (itens.get(i.produto_id) ?? 0) * i.preco_unitario * fatorDesconto,
          status_produto: statusProduto.get(i.produto_id) ?? 'ok',
          series: seriesSel.get(i.produto_id) ?? [],   // IMEIs escolhidos (vazio p/ não serializado)
        }))
      if (!itensDev.length) { setErro('Selecione ao menos um item.'); return }
      const semImei = itensDev.find((i) => venda.itens.find((x) => x.produto_id === i.produto_id)!.series.length > 0 && i.series.length === 0)
      if (semImei) { setErro(`Escolha o(s) IMEI(s) a devolver de "${semImei.nome}".`); return }
      // Misto: valida a soma AQUI também, pra dar mensagem clara antes de ir ao
      // banco (o RPC tem a mesma trava e recusa a devolução inteira se não bater).
      const usaMisto = modoMistoReemb && reembolso > 0.01
      const linhasEnvio = linhasReemb
        .map((l) => ({
          tipo: l.tipo,
          valor: Math.round((parseFloat((l.valor || '').replace(',', '.')) || 0) * 100) / 100,
          conta_id: precisaConta(l.tipo) ? (l.contaId || null) : null,
        }))
        .filter((l) => l.valor > 0)
      if (usaMisto) {
        if (linhasEnvio.length === 0) { setErro('Preencha ao menos uma forma de reembolso.'); return }
        const soma = Math.round(linhasEnvio.reduce((s, l) => s + l.valor, 0) * 100) / 100
        if (Math.abs(soma - reembolso) > 0.01) {
          setErro(`As formas somam ${fmt(soma)}, mas o reembolso é ${fmt(reembolso)}.`)
          return
        }
        // Sem conta, o valor sai "do nada" e o saldo do banco fica inflado pra
        // sempre — era exatamente o problema de antes. Exige escolher.
        const semConta = linhasEnvio.find((l) => precisaConta(l.tipo) && !l.conta_id)
        if (semConta) {
          setErro(`Escolha de qual conta sai o reembolso de ${fmt(semConta.valor)} em ${CREDITO_LABEL[semConta.tipo] ?? semConta.tipo}.`)
          return
        }
      }
      const resultado = await registrarDevolucao(t, {
        venda_id: venda.id, deposito_id: venda.deposito_id,
        pessoa_id: venda.pessoa_id, pessoa_nome: venda.pessoa_nome,
        vendedor_nome: venda.vendedor_nome, motivo, motivo_tipo: motivoTipo,
        // se não sobra reembolso (devolução só de fiado), registra como cancelamento de fiado
        tipo_credito: reembolso > 0.01 ? (usaMisto ? 'misto' : tipoCredito) : 'cancelamento_fiado',
        reembolsos: usaMisto ? linhasEnvio : undefined,
        itens: itensDev, lancamento_pendente: venda.lancamento_pendente,
        vai_para_fornecedor: vaiFornecedor,
        confirmou_gemea: confirmouGemea,
        // senha do dono: só manda se a tela está no modo "liberar com senha"
        senhaLiberacao: podeSenha ? senha : undefined,
      })
      // A recusa vem como dado (não como exceção): em produção o Next apagaria o texto
      // e o atendente veria só "error occurred in the Server Components render".
      if (!resultado.ok) { setErro(resultado.erro); setPodeSenha(!!resultado.podeLiberarComSenha); return }
      const tipo = reembolso > 0.01 ? (usaMisto ? 'misto' : tipoCredito) : 'cancelamento_fiado'
      const mensagem = mensagemDevolucao({
        tipo,
        cliente: venda.pessoa_nome ?? 'Cliente',
        valor: tipo === 'cancelamento_fiado' ? resultado.abate_fiado : resultado.reembolso,
        saldo: tipo === 'cancelamento_fiado' ? resultado.saldo_devedor : null,
        numero: venda.numero,
        produtos: itensDev.map(({ nome, quantidade }) => ({ nome, quantidade })),
      })
      const avisoTroca = resultado.aviso_troca
        ? resultado.aviso_troca
        : (resultado.trocas_criadas ?? 0) > 0
          ? `${resultado.trocas_criadas} ${resultado.trocas_criadas === 1 ? 'peça foi' : 'peças foram'} para Estoque → Trocas.`
          : null
      fechar(); setSucesso({
        mensagem,
        whatsapp: mensagem ? whatsappDevolucao(venda.telefone, mensagem) : null,
        aviso: avisoTroca,
        avisoErro: !!resultado.aviso_troca,
      })
      router.refresh()
    } catch (e) { setErro(e instanceof Error ? e.message : 'Erro ao registrar devolução.') }
    finally { setSalvando(false) }
  }

  const abrirDetalhe = async (devId: string, linha: ItemDevolucaoLinha) => {
    setCarregandoDetalhe(true); setDetalhe(null)
    try {
      const t = await authToken()
      const itensDetalhados = await buscarItensDevolucao(t, devId)
      setDetalhe({
        devId, created_at: linha.created_at, pessoa_nome: linha.pessoa_nome,
        tipo_credito: linha.tipo_credito, motivo: linha.motivo,
        itens: itensDetalhados,
      })
    } finally { setCarregandoDetalhe(false) }
  }

  const nVendaLabel = (v: VendaResumo) =>
    v.numero ? `#${String(v.numero).padStart(4, '0')} · ${v.pessoa_nome ?? 'Cliente Final'}` : (v.pessoa_nome ?? 'Cliente Final')

  const ticketMedio = nDevolucoes > 0 ? totalValor / nDevolucoes : 0

  return (
    <div className="space-y-5">

      {/* Toast */}
      {sucesso && (
        <div className="fixed top-5 right-5 z-[60] max-w-md rounded-xl bg-white p-4 text-sm text-gray-800 shadow-xl border border-green-200">
          <div className="flex items-start justify-between gap-4">
            <strong className="text-green-700">✅ Devolução registrada com sucesso!</strong>
            <button onClick={() => setSucesso(null)} className="text-gray-400 hover:text-gray-700" aria-label="Fechar">×</button>
          </div>
          {sucesso.aviso && (
            <p className={`mt-2 rounded-lg px-3 py-2 text-xs ${sucesso.avisoErro ? 'bg-amber-50 text-amber-800' : 'bg-orange-50 text-orange-800'}`}>
              📦 {sucesso.aviso}
            </p>
          )}
          {sucesso.mensagem && (
            <>
              <p className="mt-2 whitespace-pre-line text-xs text-gray-600">{sucesso.mensagem}</p>
              <div className="mt-3 flex gap-2">
                <button onClick={() => navigator.clipboard.writeText(sucesso.mensagem!)} className="rounded-lg border border-blue-200 px-3 py-2 font-semibold text-blue-700 hover:bg-blue-50">
                  Copiar mensagem
                </button>
                {sucesso.whatsapp && <a href={sucesso.whatsapp} target="_blank" rel="noopener noreferrer" className="rounded-lg bg-green-600 px-3 py-2 font-semibold text-white hover:bg-green-700">WhatsApp</a>}
              </div>
            </>
          )}
        </div>
      )}

      {/* ── Header ──────────────────────────────────────────────────────── */}
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs text-gray-400 mb-0.5">Vendas</p>
          <h2 className="text-2xl font-bold text-gray-900 tracking-tight">Devoluções</h2>
        </div>
        <button onClick={() => setOpen(true)}
          className="flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-700 active:scale-95 transition shadow-sm">
          <IconPlus className="h-4 w-4" />
          Nova Devolução
        </button>
      </div>

      {/* ── Cards ───────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: 'Devoluções',    valor: String(nDevolucoes), sub: 'no período',    cor: 'text-gray-900' },
          { label: 'Itens devolvidos', valor: String(totalItens), sub: 'unidades',   cor: 'text-blue-600' },
          { label: 'Total devolvido', valor: fmt(totalValor),     sub: 'em valor',   cor: 'text-red-600' },
          { label: 'Ticket médio',   valor: fmt(ticketMedio),     sub: 'por devolução', cor: 'text-gray-600' },
        ].map(({ label, valor, sub, cor }) => (
          <div key={label} className="rounded-xl border border-gray-100 bg-white px-4 py-3.5 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-400">{label}</p>
            <p className={`text-xl font-bold mt-1 ${cor}`}>{valor}</p>
            <p className="text-xs text-gray-400 mt-0.5">{sub}</p>
          </div>
        ))}
      </div>

      {limitado && (
        <p className="rounded-xl border border-amber-100 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          A lista mostra as <b>200 devoluções mais recentes</b> do período (os cards acima somam o período inteiro).
          {' '}
          <button onClick={() => {
            const p = new URLSearchParams({ de: filtroDe, ate: filtroAte, q: busca, tudo: '1' })
            if (filtroLoja) p.set('loja', filtroLoja)
            router.push('/painel/devolucoes?' + p.toString())
          }} className="font-semibold underline">Ver o período inteiro</button>
          {' '}(mais lento em mês cheio).
        </p>
      )}

      {/* ── Barra busca + filtros ────────────────────────────────────────── */}
      <div className="flex items-center gap-2 rounded-xl border border-gray-100 bg-white px-3 py-2 shadow-sm">
        <svg className="h-4 w-4 text-gray-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
        </svg>
        <input value={busca} onChange={(e) => setBusca(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') aplicarFiltros() }}
          placeholder="Pesquisar por produto, cliente, venda, motivo..."
          className="flex-1 bg-transparent text-sm focus:outline-none placeholder:text-gray-400" />
        {busca && (
          <button onClick={() => setBusca('')} className="text-gray-300 hover:text-gray-500">
            <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        )}
        <div className="h-4 w-px bg-gray-200 mx-1" />
        <button onClick={() => setMostrarFiltros(!mostrarFiltros)}
          className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
            mostrarFiltros ? 'bg-blue-50 text-blue-700' : 'text-gray-500 hover:bg-gray-100'
          }`}>
          <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 4h18M7 8h10M11 12h2" />
          </svg>
          Filtros
        </button>
        <button onClick={aplicarFiltros}
          className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-700 transition">
          Aplicar
        </button>
      </div>

      {mostrarFiltros && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-blue-100 bg-blue-50 px-4 py-3">
          <span className="text-xs font-semibold text-blue-700 uppercase">Período</span>
          <input type="date" value={filtroDe} onChange={(e) => setFiltroDe(e.target.value)}
            className="rounded-lg border border-blue-200 bg-white px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400" />
          <span className="text-blue-300">—</span>
          <input type="date" value={filtroAte} onChange={(e) => setFiltroAte(e.target.value)}
            className="rounded-lg border border-blue-200 bg-white px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400" />

          {lojas.length > 1 && (
            <>
              <span className="text-xs font-semibold text-blue-700 uppercase">Loja</span>
              <select value={filtroLoja} onChange={(e) => setFiltroLoja(e.target.value)}
                className="rounded-lg border border-blue-200 bg-white px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400">
                <option value="">Todas</option>
                {lojas.map(l => <option key={l} value={l}>{l}</option>)}
              </select>
            </>
          )}

          {vendedores.length > 1 && (
            <>
              <span className="text-xs font-semibold text-blue-700 uppercase">Vendedor</span>
              <select value={filtroVendedor} onChange={(e) => setFiltroVendedor(e.target.value)}
                className="rounded-lg border border-blue-200 bg-white px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400">
                <option value="">Todos</option>
                {vendedores.map(v => <option key={v} value={v}>{v}</option>)}
              </select>
            </>
          )}

          <button onClick={aplicarFiltros}
            className="ml-auto rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-blue-700 transition">
            Filtrar
          </button>
        </div>
      )}

      {/* Por que as peças voltam — clica na barra pra filtrar a lista */}
      <ResumoMotivos
        titulo="Por que as peças voltaram"
        motivos={MOTIVOS_DEVOLUCAO}
        contagem={contagemMotivos}
        selecionado={filtroMotivo}
        onSelecionar={setFiltroMotivo}
        legenda="Uma devolução conta uma vez, mesmo com várias peças. Clique numa barra pra ver só ela."
      />

      {/* ── Tabela de itens ─────────────────────────────────────────────── */}
      <div className="overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm">
        <div className="border-b border-gray-100 px-5 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-gray-800">Itens devolvidos</span>
            {linhasFiltradas.length !== linhas.length
              ? <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-semibold text-blue-700">{linhasFiltradas.length} de {linhas.length}</span>
              : linhas.length > 0 && <span className="text-xs text-gray-400">{linhas.length} {linhas.length === 1 ? 'item' : 'itens'}</span>
            }
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="border-b border-gray-50 bg-gray-50/80 text-left">
                {['Nº Venda', 'Data/Hora', 'Operador', 'Cliente', 'Produto', 'Status', 'Qtd', 'V. Unit.', 'Total', 'Crédito', ''].map((h) => (
                  <th key={h} className="px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-gray-400 whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {linhasFiltradas.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-20 text-center">
                    <div className="flex flex-col items-center gap-2">
                      <svg className="h-10 w-10 text-gray-200" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                          d="M16 15v-1a4 4 0 00-4-4H8m0 0l3 3m-3-3l3-3m9 14V5a2 2 0 00-2-2H6a2 2 0 00-2 2v16l4-2 4 2 4-2 4 2z" />
                      </svg>
                      <p className="text-sm text-gray-400">Nenhum item encontrado.</p>
                      {busca && <p className="text-xs text-gray-300">Limpe a busca ou ajuste o período.</p>}
                    </div>
                  </td>
                </tr>
              ) : linhasFiltradas.map((l) => (
                <tr key={l.item_id} className="hover:bg-blue-50/60/60 transition group">
                  <td className="px-4 py-3 whitespace-nowrap">
                    {/* Número da VENDA (#16337) — é por ele que a atendente acha a venda.
                        O id interno (`1381519d-…`) não serve para gente: fica só na busca. */}
                    <span className="font-mono text-xs font-semibold text-blue-600 bg-blue-50 border border-blue-100 rounded px-1.5 py-0.5">
                      {l.venda_numero ? `#${l.venda_numero}` : (l.venda_id ? '—' : '—')}
                    </span>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-xs text-gray-500">{fmtDt(l.created_at)}</td>
                  <td className="px-4 py-3 text-xs text-gray-500 max-w-[100px] truncate">
                    {l.operador ?? <span className="text-gray-300">—</span>}
                  </td>
                  <td className="px-4 py-3 font-medium text-gray-800 max-w-[140px] truncate">
                    {l.pessoa_nome ?? <span className="italic text-gray-400 font-normal">Cliente Final</span>}
                  </td>
                  <td className="px-4 py-3 text-gray-700 max-w-[220px]">
                    <p className="truncate font-medium">{l.produto_nome}</p>
                    {(() => {
                      const m = motivoDevolucao(l.motivo_tipo)
                      return (
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                          {m && (
                            <span className={`inline-flex shrink-0 items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold ${m.cor}`}>
                              {m.icone} {m.label}
                            </span>
                          )}
                          {l.motivo && <span className="truncate text-xs text-gray-400">{l.motivo}</span>}
                        </div>
                      )
                    })()}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${statusCor(l.status_produto)}`}>
                      {statusLabel(l.status_produto)}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-center">
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-gray-100 text-xs font-bold text-gray-600">
                      {l.quantidade}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right text-xs text-gray-500 whitespace-nowrap">{fmt(l.preco_unit)}</td>
                  <td className="px-4 py-3 text-right font-bold text-red-600 whitespace-nowrap">-{fmt(l.total_item)}</td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${
                      CREDITO_COR[l.tipo_credito] ?? 'bg-gray-100 text-gray-500 border-gray-200'
                    }`}>
                      {CREDITO_LABEL[l.tipo_credito] ?? l.tipo_credito}
                    </span>
                    {/* O crédito foi cancelado e virou dinheiro a devolver: mostra aqui,
                        para a linha não parecer que "ficou em crédito". */}
                    {l.estorno && (
                      <span
                        title={`Conta a pagar criada quando o crédito foi cancelado: ${CREDITO_LABEL.pix} de ${fmt(l.estorno.valor)} — ${l.estorno.status === 'pago' ? 'já paga' : 'ainda em aberto no Financeiro'}`}
                        className={`ml-1 inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${
                          l.estorno.status === 'pago'
                            ? 'bg-green-50 text-green-700 border-green-200'
                            : 'bg-amber-50 text-amber-700 border-amber-300'
                        }`}>
                        {l.estorno.status === 'pago' ? '→ PIX pago' : '→ PIX a pagar'}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-3 opacity-0 group-hover:opacity-100 transition">
                    <button onClick={() => abrirDetalhe(l.devolucao_id, l)}
                      className="rounded-lg border border-gray-200 px-2.5 py-1 text-xs text-gray-500 hover:bg-gray-100 transition whitespace-nowrap">
                      Ver
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {linhasFiltradas.length > 0 && (
          <div className="border-t border-gray-50 px-5 py-3 flex items-center justify-between">
            <p className="text-xs text-gray-400">{linhasFiltradas.length} {linhasFiltradas.length === 1 ? 'item' : 'itens'}</p>
            <p className="text-sm font-bold text-red-600">
              -{fmt(linhasFiltradas.reduce((s, l) => s + l.total_item, 0))}
            </p>
          </div>
        )}
      </div>

      {/* ── Modal Nova Devolução ─────────────────────────────────────────── */}
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={fechar}>
          <div className="flex max-h-[92vh] w-full max-w-lg flex-col rounded-2xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>

            {/* Header */}
            <div className="flex items-center justify-between border-b border-gray-100 px-6 py-4 shrink-0">
              <div>
                <h3 className="text-base font-bold text-gray-900">Nova Devolução</h3>
                <div className="flex items-center gap-2 mt-1.5">
                  {(['buscar', 'itens', 'confirmar'] as Step[]).map((s, i) => (
                    <div key={s} className="flex items-center gap-1.5">
                      <div className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold transition ${
                        step === s ? 'bg-blue-600 text-white' :
                        (['buscar','itens','confirmar'].indexOf(step) > i) ? 'bg-green-500 text-white' : 'bg-gray-100 text-gray-400'
                      }`}>{(['buscar','itens','confirmar'].indexOf(step) > i) ? '✓' : i + 1}</div>
                      <span className={`text-xs transition ${step === s ? 'font-semibold text-blue-700' : 'text-gray-400'}`}>
                        {s === 'buscar' ? 'Buscar venda' : s === 'itens' ? 'Mercadorias' : 'Confirmar'}
                      </span>
                      {i < 2 && <span className="text-gray-200 text-xs">›</span>}
                    </div>
                  ))}
                </div>
              </div>
              <button onClick={fechar} className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 transition">
                <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-4">

              {/* Step 1 — Buscar */}
              {step === 'buscar' && (
                <div className="space-y-3">
                  <input ref={buscaRef} value={buscaVenda}
                    onChange={(e) => setBuscaVenda(e.target.value)}
                    placeholder="Ex: 'otica frontal' (cliente + item) ou nº da venda..."
                    className="w-full rounded-xl border border-gray-200 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
                  {erro && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{erro}</p>}
                  {carregandoBusca && (
                    <div className="h-1 w-full overflow-hidden rounded-full bg-blue-100">
                      <div className="h-full w-1/3 rounded-full bg-blue-600" style={{ animation: 'barra 1s ease-in-out infinite' }} />
                    </div>
                  )}
                  {carregandoBusca
                    ? <p className="py-8 text-center text-sm text-gray-400">Buscando venda...</p>
                    : vendas.length === 0
                      ? <p className="py-8 text-center text-sm text-gray-400">{
                          !buscaVenda.trim() ? 'Digite o número da venda, o nome do cliente ou o item.'
                          : /^\d+$/.test(buscaVenda.trim()) ? `Venda #${buscaVenda.trim()} não encontrada (ou já foi devolvida).`
                          : 'Nenhuma venda encontrada.'
                        }</p>
                      : (
                        <div className="divide-y divide-gray-50 rounded-xl border border-gray-100 overflow-hidden">
                          {vendas.map((v) => (
                            <button key={v.id} onClick={() => selecionarVenda(v.id)} disabled={carregandoVenda}
                              className="flex w-full items-center justify-between px-4 py-3 text-sm hover:bg-blue-50 transition text-left disabled:opacity-50">
                              <div className="min-w-0 flex-1">
                                <p className="font-semibold text-gray-900">{nVendaLabel(v)}</p>
                                {v.itens?.length > 0 && (
                                  <ul className="mt-1 space-y-0.5 text-xs text-gray-500">
                                    {v.itens.map((it, i) => (
                                      <li key={i} className="leading-snug">• {it}</li>
                                    ))}
                                  </ul>
                                )}
                                <p className="text-xs text-gray-400 mt-0.5">{fmtDt(v.created_at)}</p>
                              </div>
                              <span className="font-bold text-gray-800 ml-4 shrink-0">{fmt(v.total)}</span>
                            </button>
                          ))}
                        </div>
                      )
                  }
                  {carregandoVenda && <p className="py-2 text-center text-sm text-gray-400">Carregando itens...</p>}
                </div>
              )}

              {/* Step 2 — Mercadorias */}
              {step === 'itens' && venda && (
                <div className="space-y-4">
                  {/* Info da venda original */}
                  <div className="rounded-xl bg-blue-50 border border-blue-100 px-4 py-3">
                    <div className="flex items-center justify-between">
                      <p className="font-semibold text-gray-900">{venda.pessoa_nome ?? 'Cliente Final'}</p>
                      {venda.numero && (
                        <span className="rounded-full bg-white border border-blue-200 px-2 py-0.5 text-xs font-bold text-blue-600">
                          #{String(venda.numero).padStart(4, '0')}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-gray-500 mt-0.5">
                      {fmtDt(venda.created_at)} · Total {fmt(venda.total)}
                    </p>
                    {/* Pagamento original — como o SIGE mostra */}
                    {venda.forma_pagamento_nome && (
                      <p className="mt-2 text-xs">
                        <span className="text-gray-500">Pago com </span>
                        <span className="font-semibold text-gray-700">{venda.forma_pagamento_nome}</span>
                      </p>
                    )}
                    {venda.fiado_restante > 0.01 && (
                      <p className="mt-2 text-xs font-semibold text-orange-600 bg-orange-50 rounded-lg px-2 py-1">
                        ⚠️ Fiado em aberto: {fmt(venda.fiado_restante)} — a devolução abate essa dívida primeiro
                      </p>
                    )}
                  </div>

                  {/* Venda GÊMEA: mesma cliente, mesmo valor, dias próximos. Duas compras
                      iguais no mesmo dia é como a devolução acabou lançada na venda errada
                      (27/11/2026): a dívida da outra foi cancelada e o PIX saiu sem conta.
                      O app não sabe qual peça voltou — quem confirma é a pessoa, aqui. */}
                  {venda.vendas_parecidas.length > 0 && (
                    <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3">
                      <p className="text-sm font-semibold text-amber-800">
                        ⚠️ Esta cliente tem outra venda de {fmt(venda.total)} nos últimos 3 dias
                      </p>
                      <ul className="mt-1 space-y-0.5 text-xs text-amber-800">
                        {venda.vendas_parecidas.map((v) => (
                          <li key={v.id}>• venda #{v.numero ?? '?'} · {fmtDt(v.created_at)}</li>
                        ))}
                      </ul>
                      <label className="mt-2 flex cursor-pointer items-start gap-2 text-xs font-medium text-amber-900">
                        <input
                          type="checkbox"
                          className="mt-0.5 h-4 w-4 rounded border-amber-300"
                          checked={confirmouGemea}
                          onChange={(e) => setConfirmouGemea(e.target.checked)}
                        />
                        <span>
                          Confirmo que a peça voltou <u>desta</u> venda
                          {venda.numero ? ` #${String(venda.numero).padStart(4, '0')}` : ''} — não da outra.
                        </span>
                      </label>
                    </div>
                  )}

                  {/* Tabela de mercadorias (estilo SIGE) */}
                  <div className="rounded-xl border border-gray-100 overflow-x-auto">
                    <table className="min-w-full text-sm">
                      <thead className="bg-gray-50 border-b border-gray-100">
                        <tr className="text-xs font-semibold uppercase text-gray-400">
                          <th className="px-3 py-2 text-left">Produto</th>
                          <th className="px-3 py-2 text-center">Qtd Máx.</th>
                          <th className="px-3 py-2 text-center">Qtd Dev.</th>
                          <th className="px-3 py-2 text-right">Valor</th>
                          <th className="px-3 py-2 text-left">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-50">
                        {venda.itens.map((item) => {
                          const qtd = itens.get(item.produto_id) ?? 0
                          const sp = statusProduto.get(item.produto_id) ?? 'ok'
                          const serial = item.series.length > 0
                          const sel = seriesSel.get(item.produto_id) ?? []
                          return (
                            <tr key={item.produto_id} className={qtd > 0 ? 'bg-blue-50/30' : ''}>
                              <td className="px-3 py-2.5">
                                <div className="flex items-start gap-2">
                                  <input type="checkbox" checked={qtd > 0}
                                    onChange={(e) => {
                                      if (serial) { marcarTodasSeries(item.produto_id, item.series, e.target.checked); return }
                                      const m = new Map(itens)
                                      m.set(item.produto_id, e.target.checked ? item.quantidade : 0)
                                      setItens(m)
                                    }}
                                    className="mt-0.5 h-4 w-4 rounded border-gray-300 text-blue-600" />
                                  <div className="min-w-0">
                                    <p className="font-medium text-gray-800 text-xs leading-tight">{item.nome}</p>
                                    <p className="text-[11px] text-gray-400">{fmt(item.preco_unitario)}/un.</p>
                                    {serial && (
                                      <div className="mt-1.5 flex flex-wrap gap-1">
                                        {item.series.map((s) => {
                                          const on = sel.includes(s)
                                          return (
                                            <button key={s} type="button" onClick={() => toggleSerie(item.produto_id, s)}
                                              className={`rounded-full border px-2 py-0.5 text-[11px] font-mono transition ${on ? 'border-amber-500 bg-amber-500 text-white' : 'border-amber-300 bg-white text-amber-800 hover:bg-amber-100'}`}>
                                              {on ? '✓ ' : ''}{s}
                                            </button>
                                          )
                                        })}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </td>
                              <td className="px-3 py-2.5 text-center text-xs text-gray-500">{item.quantidade}</td>
                              <td className="px-3 py-2.5 text-center">
                                {serial ? (
                                  <span className="text-sm font-bold">{qtd}</span>
                                ) : (
                                <div className="flex items-center justify-center gap-1">
                                  <button onClick={() => {
                                    const m = new Map(itens)
                                    m.set(item.produto_id, Math.max(0, (m.get(item.produto_id) ?? 0) - 1))
                                    setItens(m)
                                  }} className="flex h-6 w-6 items-center justify-center rounded border border-gray-200 text-gray-500 hover:bg-gray-100 transition text-base leading-none">−</button>
                                  <span className="w-6 text-center text-sm font-bold">{qtd}</span>
                                  <button onClick={() => {
                                    const m = new Map(itens)
                                    m.set(item.produto_id, Math.min(item.quantidade, (m.get(item.produto_id) ?? 0) + 1))
                                    setItens(m)
                                  }} disabled={qtd >= item.quantidade}
                                    className="flex h-6 w-6 items-center justify-center rounded border border-gray-200 text-gray-500 hover:bg-gray-100 transition text-base leading-none disabled:opacity-30 disabled:cursor-not-allowed">+</button>
                                </div>
                                )}
                              </td>
                              <td className="px-3 py-2.5 text-right">
                                <span className={`text-sm font-bold ${qtd > 0 ? 'text-red-600' : 'text-gray-300'}`}>
                                  {qtd > 0 ? fmt(qtd * item.preco_unitario) : '—'}
                                </span>
                              </td>
                              <td className="px-3 py-2.5">
                                <select value={sp} disabled={qtd === 0}
                                  onChange={(e) => {
                                    const m = new Map(statusProduto)
                                    m.set(item.produto_id, e.target.value)
                                    setStatusProduto(m)
                                  }}
                                  className={`rounded-lg border px-2 py-1 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-blue-400 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${statusCor(sp)}`}>
                                  {STATUS_PRODUTO.map((s) => (
                                    <option key={s.key} value={s.key}>{s.label}</option>
                                  ))}
                                </select>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>

                  <p className="text-[11px] text-gray-400 px-1">
                    <b className="text-green-600">OK — Venda</b> = peça boa, volta pro estoque e pode vender de novo · <b className="text-yellow-600">Troca — Saída</b> = peça sai do estoque (fornecedor/caixinha), não volta · <b className="text-red-600">Avaria — não vende</b> = peça quebrada/perdida: sai do estoque e <b>não</b> pode ser vendida
                  </p>

                  <div className="flex justify-between rounded-xl bg-gray-50 px-4 py-3 text-sm font-bold">
                    <span className="text-gray-600">Valor a devolver</span>
                    <span className={totalSelecionado > 0 ? 'text-red-600' : 'text-gray-400'}>
                      {totalSelecionado > 0 ? fmt(totalSelecionado) : '—'}
                    </span>
                  </div>
                </div>
              )}

              {/* Step 3 — Confirmar */}
              {step === 'confirmar' && venda && (
                <div className="space-y-5">
                  {/* Resumo itens */}
                  <div className="rounded-xl border border-gray-100 divide-y divide-gray-50 overflow-hidden text-sm">
                    {venda.itens.filter((i) => (itens.get(i.produto_id) ?? 0) > 0).map((i) => {
                      const q = itens.get(i.produto_id) ?? 0
                      const sp = statusProduto.get(i.produto_id) ?? 'ok'
                      return (
                        <div key={i.produto_id} className="flex items-center justify-between px-4 py-2.5 gap-2">
                          <div className="flex-1 min-w-0">
                            <p className="text-gray-700 truncate">{i.nome} <span className="text-gray-400">× {q}</span></p>
                          </div>
                          <span className={`rounded-full border px-1.5 py-0.5 text-[10px] font-semibold shrink-0 ${statusCor(sp)}`}>
                            {statusLabel(sp)}
                          </span>
                          <span className="font-semibold text-red-600 shrink-0">-{fmt(q * i.preco_unitario)}</span>
                        </div>
                      )
                    })}
                    <div className="flex justify-between px-4 py-3 bg-gray-50 font-bold">
                      <span className="text-gray-700">Total a devolver</span>
                      <span className="text-red-600">-{fmt(totalSelecionado)}</span>
                    </div>
                  </div>

                  {/* Pagamento original */}
                  {venda.forma_pagamento_nome && !venda.lancamento_pendente && (
                    <div className="rounded-xl border border-gray-100 bg-gray-50 px-4 py-3 text-sm">
                      <p className="text-xs font-semibold uppercase text-gray-400 mb-1">Pagamento original</p>
                      <p className="font-semibold text-gray-700">{venda.forma_pagamento_nome}</p>
                      <p className="text-xs text-gray-400 mt-0.5">Selecione abaixo como será feita a devolução</p>
                    </div>
                  )}

                  {/* Motivo — FECHADO e obrigatório.
                      Era texto livre e as 6 devoluções existentes tinham motivo NULL:
                      ninguém preenche, e o que se preenche não dá pra somar. A pergunta
                      "por que as peças voltam?" só tem resposta se der pra CONTAR. */}
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold uppercase text-gray-500">
                      Por que a peça voltou? <span className="text-red-500">*</span>
                    </label>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {MOTIVOS_DEVOLUCAO.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setMotivoTipo(m.id)}
                          className={`rounded-xl border px-3 py-2.5 text-left text-sm transition ${
                            motivoTipo === m.id ? `${m.cor} font-semibold ring-1 ring-inset` : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300'
                          }`}
                        >
                          <span className="mr-1.5">{m.icone}</span>{m.label}
                        </button>
                      ))}
                    </div>
                    {motivoTipo && (
                      <p className="mt-1.5 text-xs text-gray-400">
                        {MOTIVOS_DEVOLUCAO.find((m) => m.id === motivoTipo)?.ajuda}
                      </p>
                    )}
                    <input
                      value={motivo}
                      onChange={(e) => setMotivo(e.target.value)}
                      placeholder={motivoTipo === 'outro' ? 'Escreva o motivo…' : 'Detalhe (opcional)'}
                      required={motivoTipo === 'outro'}
                      className="mt-2 w-full rounded-xl border border-gray-200 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />

                    {/* Peça com defeito: não fica na loja, vai pro fornecedor.
                        Marcando, a linha já nasce na aba Trocas com a saída do estoque —
                        a atendente não precisa lançar nada em outro lugar. */}
                    <label className={`mt-3 flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2.5 text-sm transition ${
                      vaiFornecedor ? 'border-orange-300 bg-orange-50' : 'border-gray-200 bg-white hover:border-gray-300'
                    }`}>
                      <input
                        type="checkbox"
                        checked={vaiFornecedor}
                        onChange={(e) => {
                          const marcar = e.target.checked
                          setVaiFornecedor(marcar)
                          // Peça que vai pro fornecedor sai do estoque — é o mesmo que
                          // marcar "Troca · Saída" no item. Faz sozinho pra atendente não
                          // precisar decidir duas vezes (e pra IMEI não voltar como estoque).
                          setStatusProduto((m) => {
                            const novo = new Map(m)
                            for (const [pid, qtd] of itens) {
                              if (qtd < 1) continue
                              if (marcar) novo.set(pid, 'troca')
                              else if (novo.get(pid) === 'troca') novo.delete(pid)
                            }
                            return novo
                          })
                        }}
                        className="mt-0.5 h-4 w-4 shrink-0 rounded border-gray-300 text-orange-600 focus:ring-orange-500"
                      />
                      <span>
                        <span className="font-semibold text-gray-700">📦 Esta peça vai para o fornecedor</span>
                        <span className="mt-0.5 block text-xs text-gray-500">
                          Sai do estoque agora e aparece em <strong>Estoque → Trocas</strong> pro dono dizer de qual fornecedor é.
                        </span>                      </span>
                    </label>
                  </div>

                  {/* Split: abate dívida × reembolso */}
                  {(abateFiado > 0.01 || reembolso > 0.01) && (
                    <div className="rounded-xl border border-gray-100 bg-gray-50 px-4 py-3 text-sm space-y-1">
                      {/* Quando o abate cobre a divida INTEIRA, o lancamento e
                          marcado como cancelado — nao "abatido". Chamar os dois
                          casos de "abate" fazia parecer que sobrava divida mesmo
                          quando ela tinha sido apagada (duvida real do dono em
                          26/08: "como vai abater algo que esta sendo apagado?"). */}
                      {abateFiado > 0.01 && (() => {
                        const restaDivida = Math.round((venda!.fiado_restante - abateFiado) * 100) / 100
                        const quitou = restaDivida <= 0.01
                        return (
                          <div className="flex justify-between">
                            <span className="text-gray-600">
                              🤝 {quitou ? 'Dívida cancelada (fiado)' : 'Abate da dívida (fiado)'}
                              {!quitou && <span className="text-gray-400"> · resta {fmt(restaDivida)}</span>}
                            </span>
                            <span className="font-semibold text-orange-600">{fmt(abateFiado)}</span>
                          </div>
                        )
                      })()}
                      {reembolso > 0.01 && (
                        <div className="flex justify-between"><span className="text-gray-600">💵 Reembolso (parte que o cliente pagou)</span><span className="font-semibold text-blue-600">{fmt(reembolso)}</span></div>
                      )}
                    </div>
                  )}

                  {/* FIADO × DINHEIRO: cancelar a dívida e pagar o cliente são coisas
                      diferentes. Quem devolve venda fiada cancela a dívida e não dá
                      dinheiro nenhum (o cliente nunca pagou). Se a pessoa pagar por
                      fora, o cliente fica com a dívida perdoada E com o dinheiro — o
                      app não faz essa conta sozinho e o prejuízo fica invisível. */}
                  {abateFiado > 0.01 && (
                    <div className="rounded-xl border-2 border-amber-300 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-800">
                      🤝 Venda <u>fiada</u>: a dívida de {fmt(abateFiado)} será {Math.round((venda!.fiado_restante - abateFiado) * 100) / 100 <= 0.01 ? 'cancelada' : 'abatida'}.
                      {reembolso <= 0.01 && <> Esse cliente <u>não pagou</u> nada — devolver dinheiro a ele agora é prejuízo de {fmt(abateFiado)}: o app não lança essa saída.</>}
                    </div>
                  )}

                  {/* Como reembolsar a parte paga */}
                  <div>
                    <label className="block text-xs font-semibold uppercase text-gray-500 mb-2">
                      {reembolso > 0.01 ? `Reembolsar ${fmt(reembolso)} como?` : 'Como devolver?'}
                    </label>
                    {reembolso <= 0.01 ? (
                      <div className="space-y-2">
                        <div className="rounded-xl border-2 border-orange-200 bg-orange-50 px-4 py-3 text-sm font-semibold text-orange-700">
                          🤝 Sem reembolso — só abate a dívida do cliente (nada foi pago por esses itens).
                        </div>
                        {/* Devolução sem valor de reembolso NÃO gera lançamento de saída
                            no Financeiro (o RPC só grava "Devolução — nome" quando o
                            reembolso é maior que zero). Quem paga o cliente por fora
                            — PIX do banco, dinheiro do envelope — deixa o dinheiro sem
                            registro: a conta fica inflada e o DRE do mês perde a
                            despesa. O aviso é na tela porque é ali que dá pra evitar. */}
                        <div className="rounded-xl border-2 border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">
                          ⚠️ Assim o app <u>não lança saída de dinheiro</u>. Se o cliente já recebeu (ou vai receber) por PIX ou em dinheiro, preencha o valor do reembolso e escolha a forma — senão a conta do banco fica sobrando dinheiro e o mês fecha com despesa a menos.
                        </div>
                      </div>
                    ) : modoMistoReemb ? (
                      /* MISTO: uma linha por forma. Já vem sugerido espelhando como
                         a venda foi paga — a operadora só confirma, ou muda se o
                         cliente pedir diferente ("prefiro tudo em crédito"). */
                      <div className="space-y-2">
                        {linhasReemb.map((l, idx) => (
                          <div key={idx} className="space-y-1">
                            <div className="flex gap-2">
                              <select
                                value={l.tipo}
                                onChange={(e) => setLinhasReemb((p) => p.map((x, i) => i === idx ? { ...x, tipo: e.target.value, contaId: contaSugerida(e.target.value) } : x))}
                                className="flex-1 rounded-xl border border-gray-200 px-2 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                                {CREDITO_OPTS.filter((op) => op.key !== 'sem_reembolso' && (op.key !== 'credito_conta' || venda.pessoa_id)).map((op) => (
                                  <option key={op.key} value={op.key}>{op.icon} {op.label}</option>
                                ))}
                              </select>
                              <div className="relative w-28">
                                <span className="absolute left-2 top-1/2 -translate-y-1/2 text-xs text-gray-400">R$</span>
                                <input type="text" inputMode="decimal" value={l.valor} placeholder="0,00"
                                  onChange={(e) => setLinhasReemb((p) => p.map((x, i) => i === idx ? { ...x, valor: e.target.value } : x))}
                                  className="w-full rounded-xl border border-gray-200 py-2 pl-7 pr-2 text-right text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500" />
                              </div>
                              {linhasReemb.length > 1 && (
                                <button type="button" onClick={() => setLinhasReemb((p) => p.filter((_, i) => i !== idx))}
                                  className="shrink-0 rounded-lg border border-gray-200 px-2 text-gray-400 hover:bg-gray-50 hover:text-red-500">✕</button>
                              )}
                            </div>
                            {/* De QUAL conta sai o PIX/cartão. Dinheiro não tem: sai da gaveta. */}
                            {precisaConta(l.tipo) && (
                              <select
                                value={l.contaId}
                                onChange={(e) => setLinhasReemb((p) => p.map((x, i) => i === idx ? { ...x, contaId: e.target.value } : x))}
                                className="w-full rounded-xl border border-gray-200 bg-gray-50 px-2 py-1.5 text-xs text-gray-600 focus:outline-none focus:ring-2 focus:ring-blue-500">
                                <option value="">Sai de qual conta? (escolha)</option>
                                {contas.map((c) => (
                                  <option key={c.id} value={c.id}>🏦 {c.nome}{c.loja ? ` · ${c.loja}` : ''}</option>
                                ))}
                              </select>
                            )}
                            {l.tipo === 'dinheiro' && (
                              <p className="text-[11px] text-gray-400">💵 Sai da gaveta do caixa aberto.</p>
                            )}
                          </div>
                        ))}
                        <div className="flex items-center justify-between pt-1">
                          <button type="button"
                            onClick={() => setLinhasReemb((p) => [...p, { tipo: 'dinheiro', valor: faltaReemb > 0 ? faltaReemb.toFixed(2).replace('.', ',') : '', contaId: '' }])}
                            className="text-xs font-semibold text-blue-600 hover:text-blue-800">+ adicionar forma</button>
                          <span className={`text-xs font-semibold tabular-nums ${Math.abs(faltaReemb) < 0.01 ? 'text-green-600' : faltaReemb < 0 ? 'text-red-600' : 'text-gray-500'}`}>
                            {Math.abs(faltaReemb) < 0.01 ? '✓ fecha certinho' : faltaReemb > 0 ? `faltam ${fmt(faltaReemb)}` : `passou ${fmt(-faltaReemb)}`}
                          </span>
                        </div>
                        <button type="button" onClick={() => { setModoMistoReemb(false); setLinhasReemb([]) }}
                          className="text-xs text-gray-400 hover:text-gray-600">← voltar pra uma forma só</button>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <button onClick={() => venda.pessoa_id ? setTipoCredito('credito_conta') : null}
                          disabled={!venda.pessoa_id}
                          className={`w-full rounded-xl border-2 px-4 py-3 text-sm font-semibold transition flex items-center gap-3 ${
                            tipoCredito === 'credito_conta'
                              ? 'border-green-500 bg-green-50 text-green-700'
                              : venda.pessoa_id
                                ? 'border-green-200 text-green-700 hover:bg-green-50'
                                : 'border-gray-100 text-gray-300 cursor-not-allowed bg-gray-50'
                          }`}>
                          <span className="text-xl shrink-0">🎟️</span>
                          <div className="text-left">
                            <p>Vale Crédito (conta do cliente)</p>
                            <p className={`text-xs font-normal ${venda.pessoa_id ? 'text-green-600' : 'text-gray-400'}`}>
                              {venda.pessoa_id ? 'Saldo fica disponível na próxima compra' : 'Requer cliente identificado na venda'}
                            </p>
                          </div>
                          {tipoCredito === 'credito_conta' && (
                            <svg className="h-4 w-4 ml-auto text-green-600 shrink-0" fill="currentColor" viewBox="0 0 20 20">
                              <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" />
                            </svg>
                          )}
                        </button>
                        <div className="grid grid-cols-3 gap-2">
                          {/* "Sem reembolso" só pode existir quando NÃO há valor a devolver.
                              Com reembolso > 0 a opção sumia do resultado: o RPC não cria
                              lançamento para sem_reembolso/cancelamento_fiado, então o
                              dinheiro pago ao cliente fora do app não entrava no
                              Financeiro (conta inflada, DRE do mês sem a despesa). */}
                          {CREDITO_OPTS.filter(op => !op.destaque && !(op.key === 'sem_reembolso' && reembolso > 0.01) && !(op.key === 'fora_do_app' && reembolso <= 0.01)).map((op) => (
                            <button key={op.key} onClick={() => setTipoCredito(op.key)}
                              className={`rounded-xl border-2 px-3 py-2.5 text-xs font-semibold transition flex flex-col items-center gap-1 ${
                                tipoCredito === op.key
                                  ? 'border-blue-500 bg-blue-50 text-blue-700'
                                  : 'border-gray-200 text-gray-600 hover:border-gray-300 hover:bg-gray-50'
                              }`}>
                              <span className="text-base">{op.icon}</span>
                              {op.label}
                            </button>
                          ))}
                        </div>
                        {/* De ONDE sai o dinheiro — o João Vítor Maximiano França pediu clareza: dinheiro é gaveta,
                            cartão/PIX é estorno (não mexe na gaveta). */}
                        <p className="mt-2 text-xs text-gray-500">
                          {tipoCredito === 'dinheiro'
                            ? '💵 Sai da gaveta do caixa aberto — o fechamento já desconta.'
                            : tipoCredito === 'debito' || tipoCredito === 'credito'
                            ? '💳 Estorno pela maquininha — você faz na máquina. Não sai da gaveta.'
                            : tipoCredito === 'pix'
                            ? '💠 Sai da conta PagBank (a conta única da loja) — é o caminho normal. Mande o print no grupo de estornos que o robô liga a prova.'
                            : tipoCredito === 'fora_do_app'
                            ? '📲 NÃO baixa de conta nenhuma. Só use quando o dinheiro saiu de conta pessoal — se o PIX saiu do PagBank, escolha "PIX da loja".'
                            : tipoCredito === 'sem_reembolso'
                            ? '— Sem devolução de valor (troca ou cortesia).'
                            : tipoCredito === 'credito_conta'
                            ? `🎟️ Vai virar ${fmt(reembolso)} de vale-crédito para ${venda.pessoa_nome ?? 'o cliente'} — ele usa numa compra futura. Não sai dinheiro agora.`
                            : ''}
                        </p>
                        {/* Atalho pro misto. Só faz sentido oferecer quando a venda
                            entrou por mais de uma forma OU quando quem atende quer
                            dividir de qualquer jeito (cliente pede metade crédito). */}
                        <button type="button"
                          onClick={() => { setLinhasReemb(sugestaoMisto()); setModoMistoReemb(true) }}
                          className="mt-1 text-xs font-semibold text-blue-600 hover:text-blue-800">
                          ⚡ Dividir em várias formas
                          {venda.pagamentos.length > 1 && (
                            <span className="ml-1 font-normal text-gray-400">
                              (a venda foi paga em {venda.pagamentos.length} formas)
                            </span>
                          )}
                        </button>
                      </div>
                    )}
                    {reembolso > 0.01 && (
                      <label className="mt-3 flex items-start gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm">
                        <input type="checkbox" checked={confirmouReembolso} onChange={(e) => setConfirmouReembolso(e.target.checked)} className="mt-0.5 h-4 w-4 rounded border-gray-300" />
                        <span className="text-gray-700">Confirmei a forma de reembolso acima.</span>
                      </label>
                    )}
                  </div>

                  {erro && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{erro}</p>}

                  {/* Senha do dono — aparece quando a devolução fura uma regra de dinheiro
                      e o dono decide liberar mesmo assim (passa só nesta vez, com registro). */}
                  {podeSenha && (
                    <div className="rounded-xl border-2 border-amber-300 bg-amber-50 px-4 py-3 space-y-2">
                      <p className="text-sm font-semibold text-amber-800">🔑 Senha de liberação (só o dono tem)</p>
                      <input
                        type="password"
                        value={senha}
                        onChange={(e) => setSenha(e.target.value)}
                        placeholder="Digite a senha do dono"
                        autoFocus
                        className="w-full rounded-xl border border-amber-300 bg-white px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
                      />
                      <p className="text-xs text-amber-700">A devolução passa só nesta vez e fica registrada com seu login.</p>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="border-t border-gray-100 px-6 py-4 flex gap-3 shrink-0">
              {step !== 'buscar' && (
                <button onClick={() => setStep(step === 'confirmar' ? 'itens' : 'buscar')}
                  className="rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-medium text-gray-600 hover:bg-gray-50 transition">
                  ← Voltar
                </button>
              )}
              {step === 'itens' && (
                <button onClick={() => { if (totalSelecionado > 0) setStep('confirmar') }}
                  disabled={totalSelecionado === 0}
                  className="flex-1 rounded-xl bg-blue-600 py-2.5 text-sm font-bold text-white hover:bg-blue-700 transition disabled:opacity-40 disabled:cursor-not-allowed">
                  Revisar devolução →
                </button>
              )}
              {step === 'confirmar' && (
                <button onClick={confirmar} disabled={salvando || !motivoTipo || (motivoTipo === 'outro' && !motivo.trim()) || (reembolso > 0.01 && !confirmouReembolso) || (podeSenha && !senha.trim()) || (!!venda && venda.vendas_parecidas.length > 0 && !confirmouGemea)}
                  title={!motivoTipo ? 'Escolha por que a peça voltou' : (podeSenha && !senha.trim()) ? 'Digite a senha do dono' : (venda && venda.vendas_parecidas.length > 0 && !confirmouGemea) ? 'Confirme que a peça voltou desta venda' : undefined}
                  className="flex-1 rounded-xl bg-green-600 py-2.5 text-sm font-bold text-white hover:bg-green-700 transition disabled:opacity-50">
                  {salvando
                    ? <span className="inline-flex items-center gap-1.5"><Spinner className="h-3.5 w-3.5" />Registrando...</span>
                    : !motivoTipo ? 'Escolha o motivo acima'
                    : podeSenha ? '🔑 Liberar com a senha do dono'
                    : `✓ Confirmar — ${fmt(totalSelecionado)}`}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── Modal Detalhe ────────────────────────────────────────────────── */}
      {(detalhe || carregandoDetalhe) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setDetalhe(null)}>
          <div className="flex max-h-[80vh] w-full max-w-md flex-col rounded-2xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-gray-100 px-6 py-4">
              <h3 className="text-base font-bold text-gray-900">Detalhes da Devolução</h3>
              <button onClick={() => setDetalhe(null)} className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 transition">
                <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            {carregandoDetalhe && !detalhe
              ? <p className="py-14 text-center text-sm text-gray-400">Carregando...</p>
              : detalhe && (
                <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    {[
                      { label: 'Data',    valor: fmtDt(detalhe.created_at) },
                      { label: 'Cliente', valor: detalhe.pessoa_nome ?? '—' },
                      { label: 'Crédito', valor: CREDITO_LABEL[detalhe.tipo_credito] ?? detalhe.tipo_credito },
                      { label: 'Motivo',  valor: detalhe.motivo ?? '—' },
                    ].map(({ label, valor }) => (
                      <div key={label}>
                        <p className="text-xs font-semibold uppercase text-gray-400">{label}</p>
                        <p className="text-gray-800 mt-0.5">{valor}</p>
                      </div>
                    ))}
                  </div>
                  <div className="rounded-xl border border-gray-100 overflow-x-auto">
                    <table className="min-w-full text-sm">
                      <thead className="bg-gray-50">
                        <tr className="text-xs font-semibold uppercase text-gray-400">
                          <th className="px-4 py-2 text-left">Produto</th>
                          <th className="px-4 py-2 text-center">Status</th>
                          <th className="px-4 py-2 text-right">Qtd</th>
                          <th className="px-4 py-2 text-right">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-50">
                        {detalhe.itens.map((i, idx) => (
                          <tr key={idx}>
                            <td className="px-4 py-2.5 text-gray-800">{i.nome}</td>
                            <td className="px-4 py-2.5 text-center">
                              <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusCor(i.status_produto)}`}>
                                {statusLabel(i.status_produto)}
                              </span>
                            </td>
                            <td className="px-4 py-2.5 text-right text-gray-500">{i.quantidade}</td>
                            <td className="px-4 py-2.5 text-right font-bold text-red-600">-{fmt(i.total_item)}</td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="bg-gray-50 font-bold">
                          <td colSpan={3} className="px-4 py-2.5 text-gray-700">Total</td>
                          <td className="px-4 py-2.5 text-right text-red-600">
                            -{fmt(detalhe.itens.reduce((s, i) => s + i.total_item, 0))}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              )
            }
          </div>
        </div>
      )}
    </div>
  )
}
