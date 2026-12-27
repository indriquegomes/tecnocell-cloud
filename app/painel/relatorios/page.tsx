import { IconChart } from '@/components/icons'
import { createServiceClient, fetchAll, fetchAllIn } from '@/lib/supabase/server'
import { lojasDoUsuario } from '@/lib/lojas-usuario'
import Link from 'next/link'
import { Dica } from '@/components/Dica'
import { formatDate, hojeSP, diaSP, formatBRL } from '@/lib/utils'
import { ExportCsv } from './ExportCsv'
import { ExportCsvLazy } from './ExportCsvLazy'
import { ImprimirVendas } from './ImprimirVendas'
import { FluxoChart, ParetoChart, Donut, Barra } from './Charts'
import { ehCompraDeMercadoria } from '@/lib/financeiro-setores'
import { FechamentoDetalhe, type MovDetalhe } from './FechamentoDetalhe'
import { BuscaAvancada } from '@/components/BuscaAvancada'

const AMOSTRA = 200  // abas pesadas mostram só as primeiras N linhas; CSV sai completo

const fmt = formatBRL
const dtBR = (s: string) => new Date(s).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
const tipoLabel = (tipo: string | null): string => {
  if (!tipo) return 'Outro'
  if (tipo === 'dinheiro') return 'Dinheiro'
  if (tipo === 'pix') return 'PIX'
  if (tipo.startsWith('cartao')) return 'Cartão'
  if (tipo === 'fiado') return 'Fiado'
  // ANTES do includes('credito') abaixo, senão 'vale_credito' casaria com ele e o
  // vale viraria "Crédito" — misturado com o crédito loja no fechamento.
  if (tipo === 'vale_credito') return 'Vale Crédito'
  if (tipo.includes('credito') || tipo.includes('loja')) return 'Crédito'
  return 'Outro'
}
const acaoLabel: Record<string, string> = {
  'venda.finalizar': 'Venda', 'devolucao.criar': 'Devolução', 'caixa.abrir': 'Abriu caixa',
  'caixa.fechar': 'Fechou caixa', 'caixa.reforco': 'Reforço', 'caixa.retirada': 'Retirada',
}
const ctxTexto = (c: Record<string, unknown> | null) =>
  c ? Object.entries(c).filter(([, v]) => v != null && v !== '').map(([k, v]) => `${k}: ${v}`).join(' · ') || '—' : '—'
const asRows = (a: unknown[]) => a as unknown as Record<string, unknown>[]

type ItemVenda = {
  quantidade: number
  preco_unitario: number
  total_item: number
  produto_id: string
  /** custo travado no momento da venda (migration 2026-11-04) */
  custo_unitario?: number | null
  produtos: { nome: string; preco_custo: number | null } | null
  vendas: { created_at: string; status: string; pessoa_id: string | null } | null
}

export default async function RelatoriosPage({
  searchParams,
}: {
  searchParams: Promise<{ aba?: string; de?: string; ate?: string; loja?: string; caixa?: string; usuario?: string; vendedor?: string; forma?: string; cliente?: string; vstatus?: string; vnum?: string; vmin?: string; vmax?: string; catprod?: string; ordem?: string; tec?: string; osstatus?: string; tipoacao?: string; deps?: string }>
}) {
  const { aba = 'financeiro', de, ate, loja, caixa, usuario, vendedor, forma, cliente, vstatus, vnum, vmin, vmax, catprod, ordem, tec, osstatus, tipoacao, deps } = await searchParams
  const supabase = await createServiceClient()

  const hoje = hojeSP()
  const inicioMes = hojeSP().slice(0, 8) + '01'
  const dataInicio = de ?? inicioMes
  const dataFim = ate ?? hoje
  const periodo = { inicio: dataInicio + 'T00:00:00', fim: dataFim + 'T23:59:59' }

  const precisaItens = ['lucro', 'produtos', 'abc', 'dre'].includes(aba)
  const precisaClientes = ['produtos', 'abc', 'rankclientes'].includes(aba)

  // Loja selecionada → filtra vendas pelo CAIXA daquela loja (a venda não tem loja
  // direto; vem do caixa). 29/07: relatórios por loja. Ver caixa-por-loja-gate-venda.
  const { data: lojasAll } = await supabase.from('lojas').select('id, nome').order('nome')
  // Loja ativa do usuário rege o default: relatório mostra UMA loja por vez, nunca
  // mistura. Atendente restrita não consegue trocar pra loja que não opera (o
  // param da URL é ignorado se não estiver nas operáveis).
  const { ativa: lojaAtiva, operaveis } = await lojasDoUsuario().catch(() => ({ ativa: null, operaveis: [] as { id: string; nome: string }[] }))
  const lojaEfetiva = (loja && operaveis.some((l) => l.id === loja)) ? loja : (lojaAtiva?.id ?? 'todas')
  const lojaSel = lojaEfetiva !== 'todas' ? lojaEfetiva : null
  let caixasDaLoja: string[] | null = null
  if (lojaSel) {
    const { data: cxs } = await supabase.from('caixas').select('id').eq('loja_id', lojaSel)
    caixasDaLoja = (cxs ?? []).map((c) => c.id as string)
    if (caixasDaLoja.length === 0) caixasDaLoja = ['00000000-0000-0000-0000-000000000000']
  }
  // Depósitos da loja ativa — pra filtrar devoluções (devolução não tem caixa, tem depósito).
  let depositosDaLoja: string[] | null = null
  if (lojaSel) {
    const { data: dps } = await supabase.from('depositos').select('id').eq('loja_id', lojaSel)
    depositosDaLoja = (dps ?? []).map((d) => d.id as string)
    if (depositosDaLoja.length === 0) depositosDaLoja = ['00000000-0000-0000-0000-000000000000']
  }
  // Filtros de loja pras abas de dinheiro: lancamentos → loja_id; caixa/vendas →
  // caixa da loja ATIVA. Master troca no seletor; restrita só vê a própria.
  const flanc = (q: any): any => (lojaSel ? q.eq('loja_id', lojaSel) : q)
  const fcaixa = (q: any): any => (caixasDaLoja ? q.in('caixa_id', caixasDaLoja) : q)

  const abasComLoja = ['vendas', 'rankclientes', 'produtos', 'abc', 'inativos', 'lucro', 'dre', 'porvendedor', 'comissoes', 'itensvendedor', 'comparativo', 'financeiro', 'inadimplencia', 'previsaocaixa', 'fluxo', 'formas', 'periodicidade', 'porloja']

  // ---------- Financeiro (lançamentos por vencimento) ----------
  let lancamentos: { tipo: string; status: string; valor: number; data_vencimento: string; descricao: string; pessoa_nome: string }[] = []
  if (aba === 'financeiro') {
    lancamentos = await fetchAll<{ tipo: string; status: string; valor: number; data_vencimento: string; descricao: string; pessoa_nome: string }>((from, to) => flanc(supabase.from('lancamentos')
      .select('tipo, status, valor, data_vencimento, descricao, pessoa_nome')
      .gte('data_vencimento', dataInicio).lte('data_vencimento', dataFim + 'T23:59:59')
      .order('data_vencimento')).range(from, to))
  }
  // status 'cancelado' (ex.: fiado devolvido) NÃO é mais dívida — não soma em a receber/a pagar
  const totalReceber = lancamentos.filter((l) => l.tipo === 'receber' && l.status !== 'cancelado').reduce((s, l) => s + l.valor, 0)
  const totalPagar = lancamentos.filter((l) => l.tipo === 'pagar' && l.status !== 'cancelado').reduce((s, l) => s + l.valor, 0)

  // ---------- Vendas (Condensado — venda-a-venda + resumo por forma) ----------
  type VendaCond = { id: string; numero: number | null; total: number; desconto: number; created_at: string; status: string; vendedor_nome: string | null; cliente_nome: string | null; forma_nome: string | null; devolvido: number }
  let vendasLista: VendaCond[] = []
  let totalDevolucoesPeriodo = 0
  let resumoFormas: { nome: string; total: number; qtd: number }[] = []
  let vendedoresVendas: string[] = []
  let statusVendas: string[] = []
  let formasVendas: { id: string; nome: string }[] = []
  if (aba === 'vendas') {
    const raw = await fetchAll<{ id: string; numero: number | null; total: number; desconto: number; created_at: string; status: string; vendedor_nome: string | null; pessoa_id: string | null; forma_pagamento_id: string | null }>((from, to) => {
      let q = supabase.from('vendas').select('id, numero, total, desconto, created_at, status, vendedor_nome, pessoa_id, forma_pagamento_id')
        .eq('uso_interno', false)
        .gte('created_at', periodo.inicio).lte('created_at', periodo.fim)
      if (caixasDaLoja) q = q.in('caixa_id', caixasDaLoja)
      return q.order('created_at', { ascending: false }).range(from, to)
    })
    // formas cadastradas (dropdown + nome)
    const { data: formasCad } = await supabase.from('formas_pagamento').select('id, nome').order('nome')
    formasVendas = (formasCad ?? []) as { id: string; nome: string }[]
    const nomeForma = Object.fromEntries(formasVendas.map((f) => [f.id, f.nome]))
    // clientes + pagamentos por venda: independentes entre si, rodam em paralelo.
    // Antes eram 2 fetchAllIn em fila (clientes depois pagamentos) — dobrava o tempo
    // de carga do relatório de Vendas, o mais usado.
    const pids = [...new Set(raw.map((v) => v.pessoa_id).filter(Boolean))] as string[]
    const vids = raw.map((v) => v.id)
    const [pessoasRes, pags] = await Promise.all([
      pids.length
        ? fetchAllIn<{ id: string; nome: string }>(pids, (chunk, from, to) => supabase.from('pessoas').select('id, nome').in('id', chunk).range(from, to))
        : Promise.resolve([] as { id: string; nome: string }[]),
      vids.length
        ? fetchAllIn<{ venda_id: string; forma_pagamento_id: string | null; valor: number }>(vids, (chunk, from, to) => supabase.from('pagamentos_venda').select('venda_id, forma_pagamento_id, valor').in('venda_id', chunk).range(from, to))
        : Promise.resolve([] as { venda_id: string; forma_pagamento_id: string | null; valor: number }[]),
    ])
    const nomeCliente = Object.fromEntries(pessoasRes.map((p) => [p.id, p.nome]))
    const pagsPorVenda: Record<string, { nome: string; valor: number }[]> = {}
    const idsPorVenda: Record<string, Set<string>> = {}
    for (const p of pags) {
      const nome = (p.forma_pagamento_id && nomeForma[p.forma_pagamento_id]) || 'Não informado'
      ;(pagsPorVenda[p.venda_id] ||= []).push({ nome, valor: p.valor ?? 0 })
      if (p.forma_pagamento_id) (idsPorVenda[p.venda_id] ||= new Set()).add(p.forma_pagamento_id)
    }
    const base = raw.map((v) => ({
      id: v.id, numero: v.numero, total: v.total ?? 0, desconto: v.desconto ?? 0,
      created_at: v.created_at, status: v.status, vendedor_nome: v.vendedor_nome ?? null,
      cliente_nome: v.pessoa_id ? (nomeCliente[v.pessoa_id] ?? null) : null,
      forma_nome: pagsPorVenda[v.id] ? [...new Set(pagsPorVenda[v.id].map((p) => p.nome))].join(' + ') : (v.forma_pagamento_id ? (nomeForma[v.forma_pagamento_id] ?? null) : null),
      devolvido: 0,
    })).filter((v) => {
      if (forma && !(idsPorVenda[v.id]?.has(forma))) return false
      if (cliente && !(v.cliente_nome ?? '').toLowerCase().includes(cliente.toLowerCase())) return false
      if (vstatus && v.status !== vstatus) return false
      if (vnum && String(v.numero ?? '') !== vnum.trim()) return false
      if (vmin && v.total < Number(vmin)) return false
      if (vmax && v.total > Number(vmax)) return false
      return true
    })
    // dropdowns sobre a leva visível; filtro de vendedor por último pra a lista não sumir
    vendedoresVendas = [...new Set(base.map((v) => v.vendedor_nome).filter(Boolean))].sort() as string[]
    statusVendas = [...new Set(raw.map((v) => v.status).filter(Boolean))].sort() as string[]
    vendasLista = vendedor ? base.filter((v) => v.vendedor_nome === vendedor) : base
    // resumo por forma sobre as vendas visíveis (respeita loja/vendedor/forma)
    const mapaResumo: Record<string, { total: number; qtd: number }> = {}
    for (const v of vendasLista) {
      for (const pg of (pagsPorVenda[v.id] ?? [])) {
        ;(mapaResumo[pg.nome] ??= { total: 0, qtd: 0 }).total += pg.valor
        mapaResumo[pg.nome].qtd++
      }
    }
    resumoFormas = Object.entries(mapaResumo).map(([nome, r]) => ({ nome, ...r })).sort((a, b) => b.total - a.total)
    // Devoluções processadas no período → Vendas líquidas = brutas − devoluções.
    const devs = await fetchAll<{ venda_id: string | null; valor_total: number | null }>((from, to) => {
      let q = supabase.from('devolucoes')
        .select('venda_id, valor_total').gte('created_at', periodo.inicio).lte('created_at', periodo.fim)
      if (depositosDaLoja) q = q.in('deposito_id', depositosDaLoja)
      return q.range(from, to)
    })
    totalDevolucoesPeriodo = (devs ?? []).reduce((s, d) => s + (d.valor_total ?? 0), 0)
    const devolucoesPorVenda: Record<string, number> = {}
    for (const d of (devs ?? [])) if (d.venda_id) devolucoesPorVenda[d.venda_id] = (devolucoesPorVenda[d.venda_id] ?? 0) + (d.valor_total ?? 0)
    for (const v of vendasLista) v.devolvido = devolucoesPorVenda[v.id] ?? 0
  }
  const totalVendasLista = vendasLista.reduce((s, v) => s + v.total, 0)

  // ---------- Itens de venda do período (Lucro, Produtos, ABC, DRE) ----------
  type ProdAgg = { nome: string; qtd: number; vendido: number; custo: number }
  const porProduto: Record<string, ProdAgg> = {}
  let totalVendidoItens = 0, totalCustoItens = 0
  // Componentes da devolução separados, para o DRE mostrar a conta aberta
  // (receita bruta − devoluções; custo bruto − custo das peças que voltaram).
  let receitaDevolvidaPeriodo = 0, custoDevolvidoPeriodo = 0, itensDevolvidosPeriodo = 0
  // Quebra por motivo (o dono confere "de onde vem o valor de devolução"):
  // teste, desistência, peça errada, defeito… separado por como o valor voltou.
  const devolucaoPorMotivo: Record<string, { pecas: number; valor: number; entraNaReceita: boolean }> = {}
  if (precisaItens) {
    const data = await fetchAll((from, to) => {
      let q = supabase.from('itens_venda')
        .select('quantidade, preco_unitario, total_item, produto_id, custo_unitario, produtos!inner(nome, preco_custo, categoria), vendas!inner(created_at, status, pessoa_id, caixa_id)')
        .eq('vendas.status', 'concluida')
        .gte('vendas.created_at', periodo.inicio).lte('vendas.created_at', periodo.fim)
      if (caixasDaLoja) q = q.in('vendas.caixa_id', caixasDaLoja)
      if (catprod) q = q.eq('produtos.categoria', catprod)   // Condensado (equipe): filtro por categoria
      return q.range(from, to)
    })
    for (const it of (data ?? []) as unknown as ItemVenda[]) {
      const nome = it.produtos?.nome ?? '—'
      // custo_unitario = custo travado no momento da venda (migration 2026-11-04).
      // Venda antiga sem esse valor cai no preco_custo do cadastro.
      const custoLinha = (it.custo_unitario ?? it.produtos?.preco_custo ?? 0) * it.quantidade
      const vendidoLinha = it.total_item ?? it.preco_unitario * it.quantidade
      if (!porProduto[it.produto_id]) porProduto[it.produto_id] = { nome, qtd: 0, vendido: 0, custo: 0 }
      porProduto[it.produto_id].qtd += it.quantidade
      porProduto[it.produto_id].vendido += vendidoLinha
      porProduto[it.produto_id].custo += custoLinha
      totalVendidoItens += vendidoLinha
      totalCustoItens += custoLinha
    }

    // Subtrai devoluções do período — senão o relatório conta como vendido o que
    // o cliente devolveu ("20 vendidos, 5 devolvidos" virava 20 em vez de 15).
    //
    // MAS cada ponta segue a régua de docs/mapa/regra-perda-e-devolucao.md:
    //   • RECEITA só cai quando o dinheiro/crédito voltou para o cliente. Devolução
    //     `sem_reembolso` (loja ficou com o preço) NÃO reduz receita — antes reduzia, e
    //     o mês aparecia menor do que foi.
    //   • CUSTO só volta quando a peça voltou para o estoque (`status_produto = 'ok'`).
    //     Peça que não volta (troca/avaria) continua no resultado, e a perda dela é
    //     lançada como despesa ("Perda de troca"/"Perda") — estornar o custo aqui e
    //     lançar a perda depois contaria o mesmo custo duas vezes a favor da loja.
    //   • O custo usado é o TRAVADO na venda (`itens_venda.custo_unitario`), não o
    //     preço de custo do cadastro de hoje — cadastro muda, a venda não.
    const devs = await fetchAll<{ id: string; venda_id: string | null; tipo_credito: string | null }>((from, to) => {
      let q = supabase.from('devolucoes')
        .select('id, venda_id, tipo_credito').gte('created_at', periodo.inicio).lte('created_at', periodo.fim)
      if (depositosDaLoja) q = q.in('deposito_id', depositosDaLoja)   // só devoluções da loja filtrada
      return q.range(from, to)
    })
    const devIds = (devs ?? []).map((d) => d.id)
    const devInfo = new Map((devs ?? []).map((d) => [d.id, d]))
    if (devIds.length) {
      const devItens = await fetchAllIn<{ devolucao_id: string; produto_id: string; nome: string; quantidade: number; total_item: number; status_produto: string | null }>(devIds, (chunk, from, to) => supabase.from('itens_devolucao')
        .select('devolucao_id, produto_id, nome, quantidade, total_item, status_produto').in('devolucao_id', chunk).range(from, to))
      const devPids = [...new Set(devItens.map((i) => i.produto_id).filter(Boolean))] as string[]
      let custoDevById: Record<string, number> = {}
      let categoriaDevById: Record<string, string | null> = {}
      if (devPids.length) {
        const custosDev = await fetchAllIn<{ id: string; preco_custo: number | null; categoria: string | null }>(devPids, (chunk, from, to) => supabase.from('produtos').select('id, preco_custo, categoria').in('id', chunk).range(from, to))
        custoDevById = Object.fromEntries(custosDev.map((p) => [p.id, p.preco_custo ?? 0]))
        categoriaDevById = Object.fromEntries(custosDev.map((p) => [p.id, p.categoria ?? null]))
      }
      // custo travado na venda: (venda_id|produto_id) → custo_unitario
      const vendaIdsDev = [...new Set((devs ?? []).map((d) => d.venda_id).filter(Boolean))] as string[]
      const custoTravado = new Map<string, number>()
      if (vendaIdsDev.length) {
        const itensVenda = await fetchAllIn<{ venda_id: string; produto_id: string; custo_unitario: number | null }>(vendaIdsDev, (chunk, from, to) => supabase.from('itens_venda')
          .select('venda_id, produto_id, custo_unitario').in('venda_id', chunk).range(from, to))
        for (const iv of itensVenda) {
          if (iv.custo_unitario != null) custoTravado.set(`${iv.venda_id}|${iv.produto_id}`, Number(iv.custo_unitario))
        }
      }
      for (const it of devItens) {
        // Filtro de categoria vale também pras devoluções — senão item devolvido de
        // OUTRA categoria vaza no condensado filtrado ("só FRONTAL" mostrava bateria/
        // componente devolvidos como linha negativa).
        if (catprod && (categoriaDevById[it.produto_id] ?? null) !== catprod) continue
        const info = devInfo.get(it.devolucao_id)
        const nome = it.nome ?? '—'
        const qtd = Number(it.quantidade) || 0
        const devolvido = Number(it.total_item) || 0
        const pecaVoltou = (it.status_produto ?? 'ok') === 'ok'
        const dinheiroVoltou = (info?.tipo_credito ?? '') !== 'sem_reembolso'
        const custoUnit = custoTravado.get(`${info?.venda_id}|${it.produto_id}`) ?? custoDevById[it.produto_id] ?? 0
        const custoLinha = (pecaVoltou ? custoUnit : 0) * qtd
        const receitaLinha = dinheiroVoltou ? devolvido : 0
        const agg = porProduto[it.produto_id]
        if (agg) {
          agg.qtd -= qtd
          agg.vendido -= receitaLinha
          agg.custo -= custoLinha
        } else {
          // devolvido mas não vendido no período → entra negativo
          porProduto[it.produto_id] = { nome, qtd: -qtd, vendido: -receitaLinha, custo: -custoLinha }
        }
        totalVendidoItens -= receitaLinha
        totalCustoItens -= custoLinha
        receitaDevolvidaPeriodo += receitaLinha
        custoDevolvidoPeriodo += custoLinha
        itensDevolvidosPeriodo += qtd
        {
          const rotulo = !dinheiroVoltou
            ? 'Sem reembolso (loja ficou com o dinheiro)'
            : info?.tipo_credito === 'cancelamento_fiado'
              ? 'Fiado cancelado (a dívida foi cancelada)'
              : info?.tipo_credito === 'credito_conta'
                ? 'Vale-crédito (o cliente levou crédito)'
                : 'Dinheiro/PIX de volta ao cliente'
          const atual = devolucaoPorMotivo[rotulo] ?? { pecas: 0, valor: 0, entraNaReceita: dinheiroVoltou }
          atual.pecas += qtd
          atual.valor += devolvido
          devolucaoPorMotivo[rotulo] = atual
        }
      }
    }
  }
  const lucroTotal = totalVendidoItens - totalCustoItens
  const margemTotal = totalVendidoItens > 0 ? (lucroTotal / totalVendidoItens) * 100 : 0
  // Ordenação dos produtos conforme o seletor "Ordenar" (vale em lucro/produtos/abc).
  const ordenaProd = (arr: { nome: string; qtd: number; vendido: number; custo: number }[]) =>
    [...arr].sort((a, b) => {
      if (ordem === 'nome') return a.nome.localeCompare(b.nome, 'pt-BR')
      if (ordem === 'lucro') return (b.vendido - b.custo) - (a.vendido - a.custo)
      if (ordem === 'qtd') return b.qtd - a.qtd
      return b.vendido - a.vendido   // padrão: mais vendido
    })
  const rankLucro = Object.values(porProduto)
    .map((p) => ({ ...p, lucro: p.vendido - p.custo, margem: p.vendido > 0 ? ((p.vendido - p.custo) / p.vendido) * 100 : 0 }))
    .sort((a, b) => b.lucro - a.lucro)
  const rankQtd = ordenaProd(Object.values(porProduto))
  const rankValorProd = ordenaProd(Object.values(porProduto))

  // ---------- Condensado (equipe): por produto + marca/fornecedor/categoria + estoque por depósito ----------
  type CondRow = { nome: string; codigo: string | null; marca: string | null; fornecedor: string | null; qtd: number; precoCusto: number; custo: number; faturado: number; lucro: number; margem: number; estoquePorDep: Record<string, number>; estoqueTotal: number; valorEstoque: number }
  let condensado: CondRow[] = []
  let depositosCond: { id: string; nome: string }[] = []
  let catsCond: { cod: string; nome: string }[] = []
  const condTotais = { qtd: 0, custo: 0, faturado: 0, lucro: 0, estoqueTotal: 0, valorEstoque: 0 }
  if (aba === 'lucro') {
    const [{ data: deps }, { data: cats }] = await Promise.all([
      supabase.from('depositos').select('id, nome').order('nome'),
      supabase.from('categorias').select('hierarquia, nome').order('nome'),
    ])
    depositosCond = (deps ?? []) as { id: string; nome: string }[]
    catsCond = (cats ?? []).map((c) => ({ cod: c.hierarquia as string, nome: c.nome as string }))
    const pids = Object.keys(porProduto)
    if (pids.length) {
      // prodsMeta (código/marca/fornecedor) e estoque por depósito são independentes:
      // rodam em paralelo. Antes eram 2 fetchAllIn em fila, cada um paginando a lista
      // inteira de produtos da aba — dobrava o tempo da aba Lucro.
      const [prodsMeta, estoqueRows] = await Promise.all([
        fetchAllIn<{ id: string; codigo: string | null; marca: string | null; fornecedor_id: string | null; preco_custo: number | null }>(pids, (chunk, from, to) => supabase.from('produtos').select('id, codigo, marca, fornecedor_id, preco_custo').in('id', chunk).range(from, to)),
        fetchAllIn<{ produto_id: string; deposito_id: string; quantidade: number }>(pids, (chunk, from, to) => supabase.from('estoque').select('produto_id, deposito_id, quantidade').in('produto_id', chunk).range(from, to)),
      ])
      const metaById = Object.fromEntries(prodsMeta.map((p) => [p.id, p]))
      const estoquePorProd: Record<string, Record<string, number>> = {}
      for (const e of estoqueRows) { (estoquePorProd[e.produto_id] ??= {})[e.deposito_id] = (estoquePorProd[e.produto_id][e.deposito_id] ?? 0) + (e.quantidade ?? 0) }
      const fornIds = [...new Set(prodsMeta.map((p) => p.fornecedor_id).filter(Boolean))] as string[]
      let fornById: Record<string, string> = {}
      if (fornIds.length) { const fs = await fetchAllIn<{ id: string; nome: string }>(fornIds, (chunk, from, to) => supabase.from('pessoas').select('id, nome').in('id', chunk).range(from, to)); fornById = Object.fromEntries(fs.map((f) => [f.id, f.nome])) }
      condensado = pids.map((pid) => {
        const agg = porProduto[pid]
        const meta = metaById[pid] ?? {}
        const estDep = estoquePorProd[pid] ?? {}
        const estoqueTotal = Object.values(estDep).reduce((s, q) => s + q, 0)
        const precoCusto = (meta.preco_custo ?? 0) || (agg.qtd ? agg.custo / agg.qtd : 0)
        const lucro = agg.vendido - agg.custo
        return { nome: agg.nome, codigo: meta.codigo ?? null, marca: meta.marca ?? null, fornecedor: meta.fornecedor_id ? (fornById[meta.fornecedor_id] ?? null) : null, qtd: agg.qtd, precoCusto, custo: agg.custo, faturado: agg.vendido, lucro, margem: agg.vendido > 0 ? (lucro / agg.vendido) * 100 : 0, estoquePorDep: estDep, estoqueTotal, valorEstoque: estoqueTotal * precoCusto }
      }).sort((a, b) => {
        if (ordem === 'nome') return a.nome.localeCompare(b.nome, 'pt-BR')
        if (ordem === 'lucro') return b.lucro - a.lucro
        if (ordem === 'qtd') return b.qtd - a.qtd
        return b.faturado - a.faturado   // padrão: mais vendido
      })
      for (const r of condensado) { condTotais.qtd += r.qtd; condTotais.custo += r.custo; condTotais.faturado += r.faturado; condTotais.lucro += r.lucro; condTotais.estoqueTotal += r.estoqueTotal; condTotais.valorEstoque += r.valorEstoque }
    }
  }

  // ---------- Clientes (Produtos, ABC) ----------
  type CliAgg = { nome: string; qtd: number; total: number }
  const porCliente: Record<string, CliAgg> = {}
  if (precisaClientes) {
    const data = await fetchAll((from, to) => {
      let q = supabase.from('vendas').select('total, pessoa_id, pessoas(nome)').eq('status', 'concluida').eq('uso_interno', false)
        .gte('created_at', periodo.inicio).lte('created_at', periodo.fim)
      if (caixasDaLoja) q = q.in('caixa_id', caixasDaLoja)
      return q.range(from, to)
    })
    for (const v of (data ?? []) as unknown as { total: number; pessoa_id: string | null; pessoas: { nome: string } | null }[]) {
      const key = v.pessoa_id ?? 'sem'
      const nome = v.pessoas?.nome ?? 'Sem cliente'
      if (!porCliente[key]) porCliente[key] = { nome, qtd: 0, total: 0 }
      porCliente[key].qtd++
      porCliente[key].total += v.total ?? 0
    }
  }
  const rankClientes = Object.values(porCliente).sort((a, b) => b.total - a.total)
  const maxQtd = Math.max(...Object.values(porProduto).map((p) => p.qtd), 1)
  const maxCli = rankClientes[0]?.total || 1
  const maxLuc = Math.max(...rankLucro.map((p) => p.lucro), 1)

  // Curva ABC: acumula % do total e classifica A(≤80) B(≤95) C(resto)
  function classificarABC<T extends { valor: number }>(items: T[]): (T & { pctAcum: number; classe: 'A' | 'B' | 'C' })[] {
    const total = items.reduce((s, i) => s + i.valor, 0)
    let cum = 0
    return items.map((it) => {
      cum += it.valor
      const pctAcum = total > 0 ? (cum / total) * 100 : 0
      const classe: 'A' | 'B' | 'C' = pctAcum <= 80 ? 'A' : pctAcum <= 95 ? 'B' : 'C'
      return { ...it, pctAcum, classe }
    })
  }
  const abcProdutos = aba === 'abc'
    ? classificarABC(rankValorProd.map((p) => ({ nome: p.nome, qtd: p.qtd, valor: p.vendido })))
    : []
  const abcClientes = aba === 'abc'
    ? classificarABC(rankClientes.map((c) => ({ nome: c.nome, qtd: c.qtd, valor: c.total })))
    : []
  const contaClasse = (arr: { classe: string }[], c: string) => arr.filter((x) => x.classe === c).length

  // ---------- Inadimplência (fiado vencido) ----------
  type Inad = { pessoa: string; emAberto: number; titulos: number; diasAtraso: number; telefone: string | null }
  let inadimplentes: Inad[] = []
  let totalInad = 0
  if (aba === 'inadimplencia') {
    const [{ data }, pessoasData] = await Promise.all([
      flanc(supabase.from('lancamentos')
        .select('valor, valor_pago, data_vencimento, pessoa_nome')
        .eq('tipo', 'receber').eq('status', 'pendente')
        .lt('data_vencimento', hoje)),
      fetchAll((from, to) => supabase.from('pessoas').select('nome, telefone, celular').range(from, to)),
    ])
    // mapa nome → telefone (pra cobrar direto pelo relatório)
    const telPorNome: Record<string, string> = {}
    for (const p of (pessoasData ?? []) as { nome: string | null; telefone: string | null; celular: string | null }[]) {
      const tel = (p.celular || p.telefone || '').trim()
      if (p.nome && tel) telPorNome[p.nome.trim().toLowerCase()] = tel
    }
    const mapa: Record<string, Inad> = {}
    const agora = Date.now()
    for (const l of (data ?? []) as { valor: number; valor_pago: number | null; data_vencimento: string | null; pessoa_nome: string | null }[]) {
      const pessoa = l.pessoa_nome || 'Sem cliente'
      const aberto = (l.valor ?? 0) - (l.valor_pago ?? 0)
      if (aberto <= 0) continue
      const dias = l.data_vencimento ? Math.floor((agora - new Date(l.data_vencimento).getTime()) / 86400000) : 0
      if (!mapa[pessoa]) mapa[pessoa] = { pessoa, emAberto: 0, titulos: 0, diasAtraso: 0, telefone: telPorNome[pessoa.trim().toLowerCase()] ?? null }
      mapa[pessoa].emAberto += aberto
      mapa[pessoa].titulos++
      mapa[pessoa].diasAtraso = Math.max(mapa[pessoa].diasAtraso, dias)
    }
    inadimplentes = Object.values(mapa).sort((a, b) => b.emAberto - a.emAberto)
    totalInad = inadimplentes.reduce((s, i) => s + i.emAberto, 0)
  }

  // ---------- DRE (resultado do período) ----------
  let dreReceita = 0, dreDespesas = 0, dreComprasMercadoria = 0
  let dreReceitaBruta = 0
  let despesasPorCategoria: { categoria: string; valor: number }[] = []
  if (aba === 'dre') {
    // Receita (vendas) e despesas (lançamentos) são independentes — rodam em
    // paralelo (antes eram 2 fetchAll em fila).
    const [vs, ds] = await Promise.all([
      fetchAll<{ total: number | null }>((from, to) => fcaixa(supabase.from('vendas').select('total').eq('status', 'concluida').eq('uso_interno', false)
        .gte('created_at', periodo.inicio).lte('created_at', periodo.fim)).range(from, to)),
      fetchAll<{ valor: number; categoria: string | null }>((from, to) => flanc(supabase.from('lancamentos').select('valor, categoria')
        .eq('tipo', 'pagar').neq('status', 'cancelado').gte('data_vencimento', dataInicio).lte('data_vencimento', dataFim + 'T23:59:59')).range(from, to)),
    ])
    dreReceita = (vs ?? []).reduce((s, v) => s + (v.total ?? 0), 0)
    // DEVOLUÇÃO SAI DA RECEITA — menos a "sem reembolso", em que a loja ficou com o
    // dinheiro (régua em docs/mapa/regra-perda-e-devolucao.md). Antes a receita ficava
    // BRUTA de devolução enquanto o custo já saía líquido: o DRE somava duas vantagens e
    // o lucro bruto do mês aparecia maior do que foi.
    // A devolução sai da receita pela MESMA conta do bloco de itens (uma verdade só):
    // `receitaDevolvidaPeriodo` já traz o valor das devoluções que devolveram dinheiro/
    // crédito, com o mesmo filtro de loja e período.
    dreReceitaBruta = dreReceita
    dreReceita -= receitaDevolvidaPeriodo
    const catMap: Record<string, number> = {}
    for (const l of (ds ?? []) as { valor: number; categoria: string | null }[]) {
      // Mercadoria comprada é ESTOQUE, não despesa: o custo já entra no resultado
      // pelo CMV (dreCmv) no dia da venda. Somar o pagamento de fornecedor aqui
      // contava a mesma compra duas vezes e derrubava o resultado.
      if (ehCompraDeMercadoria(l.categoria)) {
        dreComprasMercadoria += l.valor ?? 0
        continue
      }
      dreDespesas += l.valor ?? 0
      const cat = (l.categoria || 'Sem categoria').trim()
      catMap[cat] = (catMap[cat] ?? 0) + (l.valor ?? 0)
    }
    despesasPorCategoria = Object.entries(catMap).map(([categoria, valor]) => ({ categoria, valor })).sort((a, b) => b.valor - a.valor)
  }
  const dreCmv = totalCustoItens
  const dreCmvBruto = totalCustoItens + custoDevolvidoPeriodo
  const dreDevolucoes = receitaDevolvidaPeriodo
  const dreCustoDevolvido = custoDevolvidoPeriodo
  const dreItensDevolvidos = itensDevolvidosPeriodo
  const dreLucroBruto = dreReceita - dreCmv
  const dreResultado = dreLucroBruto - dreDespesas

  // ---------- Fluxo de Caixa (por dia) ----------
  type DiaFluxo = { dia: string; entrada: number; saida: number; saldo: number; acumulado: number }
  let fluxo: DiaFluxo[] = []
  let fluxoEntradas = 0, fluxoSaidas = 0
  if (aba === 'fluxo') {
    // FLUXO DE CAIXA = dinheiro que ENTROU e SAIU de verdade — não faturamento.
    // Antes a entrada era vendas.total, o que contava FIADO (promessa, não
    // entrou) e ignorava fiado PAGO (entrou de verdade). Medido em 27/08 com
    // dado real: dizia R$3.208 quando só R$1.476 tinham entrado — 54% a mais.
    // Regra do dono: "fez uma dívida, ela fica devendo; pagou hoje, entra no
    // caixa de hoje. Dívida é não pagar e ponto."
    const [pagsVenda, recebimentos, devolucoes, ps] = await Promise.all([
      // o que a venda recebeu de verdade: status 'pago' (fiado é 'pendente',
      // vale é 'vale' — nenhum dos dois é dinheiro entrando). `vendas!inner(status)`
      // filtra venda CANCELADA fora — cancelar_venda não apaga pagamentos_venda
      // (só marca vendas.status='cancelada'), então sem esse filtro o dinheiro de
      // uma venda cancelada continuava contando como entrada pra sempre.
      fetchAll<{ valor: number; created_at: string }>((from, to) => {
        let q = supabase
          .from('pagamentos_venda').select('valor, created_at, vendas!inner(status, caixa_id)').eq('status', 'pago')
          .eq('vendas.status', 'concluida')
          .gte('created_at', periodo.inicio).lte('created_at', periodo.fim)
        if (caixasDaLoja) q = q.in('vendas.caixa_id', caixasDaLoja)
        return q.range(from, to)
      }),
      // dívida antiga paga hoje = entrada de hoje
      fetchAll<{ valor: number; created_at: string }>((from, to) => fcaixa(supabase
        .from('movimentos_caixa').select('valor, created_at').eq('tipo', 'recebimento')
        .gte('created_at', periodo.inicio).lte('created_at', periodo.fim)).range(from, to)),
      // dinheiro devolvido ao cliente sai do caixa (não vira lançamento a pagar)
      fetchAll<{ valor: number; created_at: string }>((from, to) => fcaixa(supabase
        .from('movimentos_caixa').select('valor, created_at').eq('tipo', 'devolucao')
        .gte('created_at', periodo.inicio).lte('created_at', periodo.fim)).range(from, to)),
      fetchAll<{ valor: number; data_pagamento: string | null }>((from, to) => flanc(supabase.from('lancamentos').select('valor, data_pagamento').eq('tipo', 'pagar').eq('status', 'pago')
        .gte('data_pagamento', dataInicio).lte('data_pagamento', dataFim + 'T23:59:59')).range(from, to)),
    ])
    const dias: Record<string, { entrada: number; saida: number }> = {}
    // `valor` JÁ É o líquido que a loja recebe: a taxa é cobrada a mais do
    // cliente e some no caminho (venda #666: cliente pagou 101,97 = valor 99
    // + taxa 2,97; a loja recebe 99). Subtrair a taxa aqui desconta duas vezes.
    for (const p of (pagsVenda ?? []) as { valor: number; created_at: string }[]) {
      const d = diaSP(p.created_at)
      ;(dias[d] ??= { entrada: 0, saida: 0 }).entrada += p.valor ?? 0
    }
    for (const r of (recebimentos ?? []) as { valor: number; created_at: string }[]) {
      const d = diaSP(r.created_at)
      ;(dias[d] ??= { entrada: 0, saida: 0 }).entrada += r.valor ?? 0
    }
    for (const dv of (devolucoes ?? []) as { valor: number; created_at: string }[]) {
      const d = diaSP(dv.created_at)
      ;(dias[d] ??= { entrada: 0, saida: 0 }).saida += dv.valor ?? 0
    }
    for (const p of (ps ?? []) as { valor: number; data_pagamento: string | null }[]) {
      const d = (p.data_pagamento ?? '').slice(0, 10)   // já é DATE, não timestamp
      if (!d) continue
      ;(dias[d] ??= { entrada: 0, saida: 0 }).saida += p.valor ?? 0
    }
    let acc = 0
    fluxo = Object.entries(dias).sort(([a], [b]) => a.localeCompare(b)).map(([dia, v]) => {
      const saldo = v.entrada - v.saida
      acc += saldo
      fluxoEntradas += v.entrada
      fluxoSaidas += v.saida
      return { dia, entrada: v.entrada, saida: v.saida, saldo, acumulado: acc }
    })
  }

  // ---------- Estoque (valor + crítico + previsão de compra) ----------
  type EstRow = { produto_id: string; nome: string; quantidade: number; deposito: string; preco: number; custo: number; minimo: number }
  let estoque: EstRow[] = []
  let valorCusto = 0, valorVenda = 0
  let criticos: { nome: string; qtd: number; minimo: number }[] = []
  let previsao: { nome: string; estoque: number; vendido30: number; sugestao: number }[] = []
  if (aba === 'estoque') {
    const limite30 = new Date(Date.now() - 30 * 86400000).toISOString()
    // Estoque atual e vendas dos últimos 30 dias são independentes — rodam em
    // paralelo (antes eram 2 fetchAll em fila).
    const [data, v30] = await Promise.all([
      fetchAll((from, to) => supabase.from('estoque')
        .select('produto_id, quantidade, produtos(nome, preco, preco_custo, estoque_minimo, ativo), depositos(nome)')
        .gt('quantidade', 0).range(from, to)),
      fetchAll((from, to) => supabase.from('itens_venda')
        .select('quantidade, produto_id, vendas!inner(created_at, status)')
        .eq('vendas.status', 'concluida').gte('vendas.created_at', limite30).range(from, to)),
    ])
    estoque = (data ?? []).map((e) => {
      const p = e.produtos as unknown as { nome: string; preco: number; preco_custo: number | null; estoque_minimo: number | null; ativo: boolean } | null
      return {
        produto_id: e.produto_id, nome: p?.nome ?? '—', preco: p?.preco ?? 0, custo: p?.preco_custo ?? 0,
        minimo: p?.estoque_minimo ?? 0, quantidade: e.quantidade,
        deposito: (e.depositos as unknown as { nome: string } | null)?.nome ?? '—',
      }
    }).sort((a, b) => b.quantidade * b.custo - a.quantidade * a.custo)
    valorCusto = estoque.reduce((s, e) => s + e.quantidade * e.custo, 0)
    valorVenda = estoque.reduce((s, e) => s + e.quantidade * e.preco, 0)

    // total por produto (soma depósitos)
    const totPorProd: Record<string, { nome: string; qtd: number; minimo: number }> = {}
    for (const e of estoque) {
      if (!totPorProd[e.produto_id]) totPorProd[e.produto_id] = { nome: e.nome, qtd: 0, minimo: e.minimo }
      totPorProd[e.produto_id].qtd += e.quantidade
    }
    criticos = Object.values(totPorProd).filter((p) => p.minimo > 0 && p.qtd <= p.minimo)
      .map((p) => ({ nome: p.nome, qtd: p.qtd, minimo: p.minimo }))
      .sort((a, b) => a.qtd - b.qtd)

    // Previsão de compra: vendas dos últimos 30 dias × estoque atual
    const vendido30: Record<string, number> = {}
    for (const it of (v30 ?? []) as unknown as { quantidade: number; produto_id: string }[]) {
      vendido30[it.produto_id] = (vendido30[it.produto_id] ?? 0) + it.quantidade
    }
    previsao = Object.entries(totPorProd)
      .map(([id, p]) => ({ nome: p.nome, estoque: p.qtd, vendido30: vendido30[id] ?? 0 }))
      .filter((p) => p.vendido30 > 0 && p.estoque < p.vendido30) // gira mais do que tem em estoque
      .map((p) => ({ ...p, sugestao: Math.max(0, Math.ceil(p.vendido30 - p.estoque)) }))
      .sort((a, b) => b.sugestao - a.sugestao)
  }

  // ---------- Imobilizado (valor do estoque por categoria) ----------
  let depsList: { id: string; nome: string }[] = []
  let imobDepSel: string[] | null = null
  let imobPorCat: { categoria: string; custo: number; venda: number; qtd: number; n: number }[] = []
  let imobTotalCusto = 0
  let imobTotalVenda = 0
  if (aba === 'imobilizado') {
    const depsRes = await supabase.from('depositos').select('id, nome').order('nome')
    depsList = depsRes.data ?? []
    imobDepSel = deps && deps !== 'todas' ? deps.split(',').filter(Boolean) : null
    const data = await fetchAll((from, to) => supabase.from('estoque')
      .select('quantidade, deposito_id, produtos(categoria, preco, preco_custo)')
      .gt('quantidade', 0).range(from, to))
    const byCat: Record<string, { custo: number; venda: number; qtd: number; n: number }> = {}
    for (const e of (data ?? [])) {
      if (imobDepSel && !imobDepSel.includes(e.deposito_id)) continue
      const p = e.produtos as unknown as { categoria: string | null; preco: number; preco_custo: number | null } | null
      const cat = (p?.categoria || 'SEM CATEGORIA').toUpperCase()
      const custo = (p?.preco_custo ?? 0) * e.quantidade
      const venda = (p?.preco ?? 0) * e.quantidade
      imobTotalCusto += custo
      imobTotalVenda += venda
      byCat[cat] = byCat[cat] || { custo: 0, venda: 0, qtd: 0, n: 0 }
      byCat[cat].custo += custo
      byCat[cat].venda += venda
      byCat[cat].qtd += Number(e.quantidade)
      byCat[cat].n++
    }
    imobPorCat = Object.entries(byCat).map(([categoria, v]) => ({ categoria, ...v })).sort((a, b) => b.custo - a.custo)
  }

  // ---------- Formas de pagamento ----------
  let rankFormas: { nome: string; total: number; qtd: number }[] = []
  let totalFormas = 0
  if (aba === 'formas') {
    const vs = await fetchAll<{ id: string }>((from, to) => fcaixa(supabase.from('vendas').select('id').eq('status', 'concluida').eq('uso_interno', false)
      .gte('created_at', periodo.inicio).lte('created_at', periodo.fim)).range(from, to))
    const ids = (vs ?? []).map((v) => v.id)
    if (ids.length) {
      const [pgs, { data: formas }] = await Promise.all([
        fetchAllIn<{ valor: number; forma_pagamento_id: string | null }>(ids, (chunk, from, to) => supabase.from('pagamentos_venda').select('valor, forma_pagamento_id').in('venda_id', chunk).range(from, to)),
        supabase.from('formas_pagamento').select('id, nome'),
      ])
      const nomeF = Object.fromEntries((formas ?? []).map((f) => [f.id, f.nome]))
      const mapa: Record<string, { total: number; qtd: number }> = {}
      for (const p of (pgs ?? []) as { valor: number; forma_pagamento_id: string | null }[]) {
        const nome = (p.forma_pagamento_id && nomeF[p.forma_pagamento_id]) || 'Não informado'
        ;(mapa[nome] ??= { total: 0, qtd: 0 }).total += p.valor ?? 0
        mapa[nome].qtd++
      }
      rankFormas = Object.entries(mapa).map(([nome, v]) => ({ nome, ...v })).sort((a, b) => b.total - a.total)
      totalFormas = rankFormas.reduce((s, f) => s + f.total, 0)
    }
  }

  // ---------- Vendas por loja ----------
  let rankLojas: { nome: string; total: number; qtd: number }[] = []
  if (aba === 'porloja') {
    const [vs, { data: lojasData }] = await Promise.all([
      fetchAll((from, to) => fcaixa(supabase.from('vendas').select('total, deposito_id, depositos(nome, loja_id)').eq('status', 'concluida').eq('uso_interno', false)
        .gte('created_at', periodo.inicio).lte('created_at', periodo.fim)).range(from, to)),
      supabase.from('lojas').select('id, nome'),
    ])
    const nomeLoja = Object.fromEntries((lojasData ?? []).map((l) => [l.id, l.nome]))
    const mapa: Record<string, { total: number; qtd: number }> = {}
    for (const v of (vs ?? []) as unknown as { total: number; depositos: { nome: string; loja_id: string | null } | null }[]) {
      const loja = (v.depositos?.loja_id && nomeLoja[v.depositos.loja_id]) || v.depositos?.nome || 'Sem loja'
      ;(mapa[loja] ??= { total: 0, qtd: 0 }).total += v.total ?? 0
      mapa[loja].qtd++
    }
    rankLojas = Object.entries(mapa).map(([nome, v]) => ({ nome, ...v })).sort((a, b) => b.total - a.total)
  }

  // ---------- Vendas por vendedor ----------
  let rankVendedores: { nome: string; total: number; qtd: number }[] = []
  if (aba === 'porvendedor') {
    const data = await fetchAll<{ total: number; vendedor_nome: string | null }>((from, to) => {
      let q = supabase.from('vendas').select('total, vendedor_nome').eq('status', 'concluida').eq('uso_interno', false)
        .gte('created_at', periodo.inicio).lte('created_at', periodo.fim)
      if (caixasDaLoja) q = q.in('caixa_id', caixasDaLoja)
      return q.range(from, to)
    })
    const mapa: Record<string, { total: number; qtd: number }> = {}
    for (const v of (data ?? []) as { total: number; vendedor_nome: string | null }[]) {
      const nome = v.vendedor_nome || 'Sem vendedor'
      ;(mapa[nome] ??= { total: 0, qtd: 0 }).total += v.total ?? 0
      mapa[nome].qtd++
    }
    rankVendedores = Object.entries(mapa).map(([nome, v]) => ({ nome, ...v })).sort((a, b) => b.total - a.total)
  }

  // ---------- Periodicidade (dia da semana) ----------
  const DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']
  let periodicidade: { dia: string; total: number; qtd: number }[] = []
  if (aba === 'periodicidade') {
    const data = await fetchAll<{ total: number; created_at: string }>((from, to) => fcaixa(supabase.from('vendas').select('total, created_at').eq('status', 'concluida').eq('uso_interno', false)
      .gte('created_at', periodo.inicio).lte('created_at', periodo.fim)).range(from, to))
    const buckets = DIAS.map((dia) => ({ dia, total: 0, qtd: 0 }))
    for (const v of (data ?? []) as { total: number; created_at: string }[]) {
      const wd = new Date(new Date(v.created_at).toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' })).getDay()
      buckets[wd].total += v.total ?? 0
      buckets[wd].qtd++
    }
    periodicidade = buckets
  }
  const maxPeriodo = Math.max(...periodicidade.map((p) => p.total), 1)

  // ---------- Clientes inativos (compraram mas sumiram há 60+ dias) ----------
  let inativos: { nome: string; ultima: string; dias: number }[] = []
  if (aba === 'inativos') {
    const [vs, ps] = await Promise.all([
      fetchAll<{ pessoa_id: string; created_at: string }>((from, to) => {
        let q = supabase.from('vendas').select('pessoa_id, created_at').eq('status', 'concluida').eq('uso_interno', false).not('pessoa_id', 'is', null)
        if (caixasDaLoja) q = q.in('caixa_id', caixasDaLoja)
        return q.range(from, to)
      }),
      fetchAll((from, to) => supabase.from('pessoas').select('id, nome').in('tipo', ['cliente', 'ambos']).eq('ativo', true).range(from, to)),
    ])
    const ultimaPorPessoa: Record<string, string> = {}
    for (const v of (vs ?? []) as { pessoa_id: string; created_at: string }[]) {
      if (!ultimaPorPessoa[v.pessoa_id] || v.created_at > ultimaPorPessoa[v.pessoa_id]) ultimaPorPessoa[v.pessoa_id] = v.created_at
    }
    const nomeP = Object.fromEntries((ps ?? []).map((p) => [p.id, p.nome]))
    const agora = Date.now()
    // equipe: filtrar por PERÍODO = clientes cuja ÚLTIMA compra caiu dentro do intervalo
    // escolhido (candidatos a reativar). Antes usava dias>=60 fixo sobre TODA a história
    // importada do SIGE → poluía com quem "nunca comprou de verdade". Loja já filtra via caixa.
    const ini = new Date(periodo.inicio).getTime(), fim = new Date(periodo.fim).getTime()
    inativos = Object.entries(ultimaPorPessoa)
      .map(([id, ultima]) => ({ nome: nomeP[id], ultima, dias: Math.floor((agora - new Date(ultima).getTime()) / 86400000) }))
      .filter((x) => { const t = new Date(x.ultima).getTime(); return x.nome && t >= ini && t <= fim })
      .sort((a, b) => b.dias - a.dias)
  }

  // ---------- Aniversariantes do mês ----------
  let aniversariantes: { nome: string; dia: number; telefone: string | null }[] = []
  if (aba === 'aniversarios') {
    const mesAtual = new Date().getMonth() + 1
    const data = await fetchAll((from, to) => supabase.from('pessoas').select('nome, data_nascimento, telefone, celular').not('data_nascimento', 'is', null).range(from, to))
    aniversariantes = (data ?? [])
      .map((p) => {
        const d = new Date((p.data_nascimento as string) + 'T12:00:00')
        return { nome: p.nome as string, mes: d.getMonth() + 1, dia: d.getDate(), telefone: (p.telefone as string) || (p.celular as string) || null }
      })
      .filter((p) => p.mes === mesAtual)
      .sort((a, b) => a.dia - b.dia)
  }

  // ---------- Comissões (por LOJA — a venda é da loja, não do vendedor) ----------
  // A comissão é 0,5% de (venda bruta − devoluções das vendas do período), dividida
  // igualmente entre o time da loja. Não existe comissão por vendedor: o nome na venda
  // é histórico. Quem quiser "quanto cada um atendeu" usa o relatório de vendas.
  let comissoesLoja: { loja: string; bruto: number; devolvido: number; comissao: number; time: number; porPessoa: number }[] = []
  let comissaoPctG = 0, totalComissao = 0, totalTime = 0
  if (aba === 'comissoes') {
    const [{ data: cfg }, { data: cfgTime }, { data: deps }, { data: lojasCom }, vs, devs] = await Promise.all([
      supabase.from('configuracoes').select('valor').eq('chave', 'pdv').maybeSingle(),
      supabase.from('configuracoes').select('valor').eq('chave', 'time_comissao').maybeSingle(),
      supabase.from('depositos').select('id, loja_id'),
      supabase.from('lojas').select('id, nome'),
      fetchAll<{ id: string; total: number; deposito_id: string | null }>((from, to) => {
        let q = supabase.from('vendas').select('id, total, deposito_id').eq('status', 'concluida').eq('uso_interno', false)
          .gte('created_at', periodo.inicio).lte('created_at', periodo.fim)
        if (caixasDaLoja) q = q.in('caixa_id', caixasDaLoja)
        return q.range(from, to)
      }),
      fetchAll<{ venda_id: string | null; valor_total: number | null }>((from, to) =>
        supabase.from('devolucoes').select('venda_id, valor_total').range(from, to)),
    ])
    comissaoPctG = Number((cfg?.valor as Record<string, number> | null)?.comissao_percentual ?? 0)
    const nomeDaLojaCom = Object.fromEntries(((lojasCom ?? []) as { id: string; nome: string }[]).map((l) => [l.id, l.nome]))
    const time = ((cfgTime?.valor ?? {}) as Record<string, string[]>)
    const lojaDoDep = new Map(((deps ?? []) as { id: string; loja_id: string | null }[]).map((d) => [d.id, d.loja_id]))
    const lojaDaVenda = new Map<string, string | null>()
    const bruto: Record<string, number> = {}
    for (const v of vs) {
      const loja = v.deposito_id ? lojaDoDep.get(v.deposito_id) ?? null : null
      lojaDaVenda.set(v.id, loja)
      if (!loja) continue
      bruto[loja] = (bruto[loja] ?? 0) + Number(v.total ?? 0)
    }
    const devolvido: Record<string, number> = {}
    for (const d of devs) {
      const loja = d.venda_id ? lojaDaVenda.get(d.venda_id) : null
      if (!loja) continue
      devolvido[loja] = (devolvido[loja] ?? 0) + Number(d.valor_total ?? 0)
    }
    comissoesLoja = Object.entries(bruto).map(([loja, b]) => {
      const dev = devolvido[loja] ?? 0
      const comissao = Math.round((b - dev) * (comissaoPctG / 100) * 100) / 100
      const pessoas = (time[loja] ?? []).filter(Boolean).length
      return {
        loja: nomeDaLojaCom[loja] ?? 'Sem loja',
        bruto: b,
        devolvido: dev,
        comissao,
        time: pessoas,
        porPessoa: pessoas > 0 ? Math.round((comissao / pessoas) * 100) / 100 : 0,
      }
    }).filter((c) => c.time > 0).sort((a, b) => b.comissao - a.comissao)
    totalComissao = comissoesLoja.reduce((s, c) => s + c.comissao, 0)
    totalTime = comissoesLoja.reduce((s, c) => s + c.time, 0)
  }

  // ---------- Previsão de Caixa (lançamentos futuros pendentes) ----------
  let prevCaixa: { data: string; descricao: string; tipo: string; valor: number; saldo: number }[] = []
  let prevReceber = 0, prevPagar = 0
  if (aba === 'previsaocaixa') {
    const data = await fetchAll<{ descricao: string | null; valor: number | null; valor_pago: number | null; tipo: string; data_vencimento: string }>((from, to) => flanc(supabase.from('lancamentos')
      .select('descricao, valor, valor_pago, tipo, data_vencimento')
      .eq('status', 'pendente').gte('data_vencimento', hoje).order('data_vencimento')).range(from, to))
    let saldo = 0
    prevCaixa = (data ?? []).map((l) => {
      const rest = (l.valor ?? 0) - (l.valor_pago ?? 0)
      const signed = l.tipo === 'receber' ? rest : -rest
      saldo += signed
      if (l.tipo === 'receber') prevReceber += rest; else prevPagar += rest
      return { data: l.data_vencimento as string, descricao: (l.descricao as string) || '—', tipo: l.tipo as string, valor: signed, saldo }
    })
  }

  // ---------- Comparativo (período atual × anterior) ----------
  type Comp = { receita: number; despesas: number; nvendas: number }
  let compAtual: Comp = { receita: 0, despesas: 0, nvendas: 0 }
  let compAnt: Comp = { receita: 0, despesas: 0, nvendas: 0 }
  if (aba === 'comparativo') {
    const msLen = new Date(dataFim + 'T23:59:59').getTime() - new Date(dataInicio + 'T00:00:00').getTime()
    const prevFim = new Date(new Date(dataInicio + 'T00:00:00').getTime() - 1)
    const prevIni = new Date(prevFim.getTime() - msLen)
    const janela = async (ini: string, fim: string): Promise<Comp> => {
      const [vs, ds] = await Promise.all([
        fetchAll<{ total: number | null }>((from, to) => {
          let q = supabase.from('vendas').select('total').eq('status', 'concluida').eq('uso_interno', false).gte('created_at', ini).lte('created_at', fim)
          if (caixasDaLoja) q = q.in('caixa_id', caixasDaLoja)
          return q.range(from, to)
        }),
        fetchAll<{ valor: number | null; categoria: string | null }>((from, to) => flanc(supabase.from('lancamentos').select('valor, categoria').eq('tipo', 'pagar').gte('data_vencimento', ini.slice(0, 10)).lte('data_vencimento', fim.slice(0, 10) + 'T23:59:59')).range(from, to)),
      ])
      return {
        receita: (vs ?? []).reduce((s, v) => s + (v.total ?? 0), 0),
        // compra de mercadoria é estoque, não despesa (mesma regra da DRE)
        despesas: (ds ?? []).filter((l) => !ehCompraDeMercadoria(l.categoria)).reduce((s, l) => s + (l.valor ?? 0), 0),
        nvendas: (vs ?? []).length,
      }
    }
    compAtual = await janela(periodo.inicio, periodo.fim)
    compAnt = await janela(prevIni.toISOString(), prevFim.toISOString())
  }
  const variacao = (a: number, b: number) => b === 0 ? (a > 0 ? 100 : 0) : ((a - b) / b) * 100

  // ---------- Itens por vendedor ----------
  let itensVendedor: { vendedor: string; itens: { nome: string; qtd: number; valor: number }[] }[] = []
  if (aba === 'itensvendedor') {
    const data = await fetchAll((from, to) => {
      let q = supabase.from('itens_venda')
        .select('quantidade, total_item, produtos(nome), vendas!inner(vendedor_nome, status, created_at, caixa_id)')
        .eq('vendas.status', 'concluida').gte('vendas.created_at', periodo.inicio).lte('vendas.created_at', periodo.fim)
      if (caixasDaLoja) q = q.in('vendas.caixa_id', caixasDaLoja)
      return q.range(from, to)
    })
    const mapa: Record<string, Record<string, { nome: string; qtd: number; valor: number }>> = {}
    for (const it of (data ?? []) as unknown as { quantidade: number; total_item: number; produtos: { nome: string } | null; vendas: { vendedor_nome: string | null } | null }[]) {
      const vend = it.vendas?.vendedor_nome || 'Sem vendedor'
      const nome = it.produtos?.nome ?? '—'
      const m = (mapa[vend] ??= {})
      ;(m[nome] ??= { nome, qtd: 0, valor: 0 }).qtd += it.quantidade
      m[nome].valor += it.total_item ?? 0
    }
    itensVendedor = Object.entries(mapa).map(([vendedor, prods]) => ({
      vendedor, itens: Object.values(prods).sort((a, b) => b.qtd - a.qtd).slice(0, 8),
    })).sort((a, b) => b.itens.reduce((s, i) => s + i.valor, 0) - a.itens.reduce((s, i) => s + i.valor, 0))
  }

  // ---------- Precificação (lista de preços) ----------
  let precos: { nome: string; custo: number; preco: number; minimo: number; margem: number }[] = []
  let totalPrecos = 0
  if (aba === 'precificacao') {
    // Só busca as 200 primeiras (AMOSTRA) + o total exato. Antes buscava TODOS os
    // produtos ativos só pra mostrar 200 e o "de X" — economiza a lista inteira.
    // O CSV continua completo: o ExportCsvLazy re-busca tudo sob demanda.
    const { data, count } = await supabase.from('produtos').select('nome, preco, preco_custo, preco_minimo', { count: 'exact' }).eq('ativo', true).order('nome').limit(AMOSTRA)
    totalPrecos = count ?? 0
    precos = (data ?? []).map((p) => {
      const custo = p.preco_custo ?? 0, preco = p.preco ?? 0
      return { nome: p.nome as string, custo, preco, minimo: (p as { preco_minimo?: number | null }).preco_minimo ?? 0, margem: custo > 0 ? ((preco - custo) / custo) * 100 : 0 }
    })
  }

  // ---------- Pedidos / Orçamentos ----------
  let pedidosLista: { numero: number | null; tipo: string; status: string; total: number; created_at: string; cliente: string }[] = []
  const pedidosResumo: Record<string, number> = {}
  if (aba === 'pedidos') {
    const { data } = await supabase.from('pedidos')
      .select('numero, tipo, status, total, created_at, pessoas(nome)')
      .gte('created_at', periodo.inicio).lte('created_at', periodo.fim).order('created_at', { ascending: false }).limit(300)
    pedidosLista = (data ?? []).map((p) => {
      const st = (p.status as string) || 'rascunho'
      pedidosResumo[st] = (pedidosResumo[st] ?? 0) + 1
      return { numero: p.numero as number | null, tipo: (p.tipo as string) || 'orcamento', status: st, total: (p.total as number) ?? 0, created_at: p.created_at as string, cliente: (p.pessoas as unknown as { nome: string } | null)?.nome ?? '—' }
    })
  }

  // ---------- Entrada de Produtos (compras por período) ----------
  let entradas: { nome: string; qtd: number; valor: number }[] = []
  let totalEntradas = 0
  if (aba === 'entradas') {
    const notas = await fetchAll((from, to) => supabase.from('notas_entrada').select('id').eq('status', 'recebida')
      .gte('data_entrada', dataInicio).lte('data_entrada', dataFim + 'T23:59:59').range(from, to))
    const ids = (notas ?? []).map((n) => n.id as string)
    if (ids.length) {
      const data = await fetchAllIn(ids, (chunk, from, to) => supabase.from('itens_nota_entrada')
        .select('quantidade, total_item, preco_unitario, produtos(nome)').in('nota_id', chunk).range(from, to))
      const mapa: Record<string, { nome: string; qtd: number; valor: number }> = {}
      for (const it of (data ?? []) as unknown as { quantidade: number; total_item: number | null; preco_unitario: number; produtos: { nome: string } | null }[]) {
        const nome = it.produtos?.nome ?? '—'
        ;(mapa[nome] ??= { nome, qtd: 0, valor: 0 }).qtd += it.quantidade
        mapa[nome].valor += it.total_item ?? it.preco_unitario * it.quantidade
      }
      entradas = Object.values(mapa).sort((a, b) => b.valor - a.valor)
      totalEntradas = entradas.reduce((s, e) => s + e.valor, 0)
    }
  }

  // ---------- Produtos por Fornecedor ----------
  let porFornecedor: { fornecedor: string; produtos: number }[] = []
  if (aba === 'porfornecedor') {
    const data = await fetchAll((from, to) => supabase.from('produtos').select('fornecedor_id, pessoas(nome)').eq('ativo', true).range(from, to))
    const mapa: Record<string, number> = {}
    for (const p of (data ?? []) as unknown as { fornecedor_id: string | null; pessoas: { nome: string } | null }[]) {
      const f = p.pessoas?.nome || 'Sem fornecedor'
      mapa[f] = (mapa[f] ?? 0) + 1
    }
    porFornecedor = Object.entries(mapa).map(([fornecedor, produtos]) => ({ fornecedor, produtos })).sort((a, b) => b.produtos - a.produtos)
  }

  // ---------- Inventário (folha de contagem) ----------
  let inventario: { nome: string; deposito: string; sistema: number; custo: number }[] = []
  let totalInventario = 0
  if (aba === 'inventario') {
    // Busca as 200 primeiras (por nome) + o total exato. Antes buscava TODAS as
    // linhas de estoque só pra mostrar 200 e o "de X". O CSV continua completo.
    const { data, count } = await supabase.from('estoque').select('quantidade, produtos(nome, preco_custo), depositos(nome)', { count: 'exact' }).gt('quantidade', 0).order('produto_id').limit(AMOSTRA)
    totalInventario = count ?? 0
    inventario = (data ?? []).map((e) => ({
      nome: (e.produtos as unknown as { nome: string } | null)?.nome ?? '—',
      deposito: (e.depositos as unknown as { nome: string } | null)?.nome ?? '—',
      sistema: e.quantidade, custo: (e.produtos as unknown as { preco_custo: number | null } | null)?.preco_custo ?? 0,
    })).sort((a, b) => a.nome.localeCompare(b.nome))
  }

  // ---------- Movimentações x Saldo ----------
  let movSaldo: { nome: string; entradas: number; saidas: number; saldo: number }[] = []
  if (aba === 'movsaldo') {
    const [movs, est] = await Promise.all([
      fetchAll((from, to) => supabase.from('movimentacoes_estoque').select('produto_id, operacao, quantidade, produtos(nome)')
        .gte('created_at', periodo.inicio).lte('created_at', periodo.fim).range(from, to)),
      fetchAll((from, to) => supabase.from('estoque').select('produto_id, quantidade').gt('quantidade', 0).range(from, to)),
    ])
    const saldoAtual: Record<string, number> = {}
    for (const e of (est ?? []) as { produto_id: string; quantidade: number }[]) saldoAtual[e.produto_id] = (saldoAtual[e.produto_id] ?? 0) + e.quantidade
    const mapa: Record<string, { nome: string; entradas: number; saidas: number }> = {}
    for (const m of (movs ?? []) as unknown as { produto_id: string; operacao: string; quantidade: number; produtos: { nome: string } | null }[]) {
      const nome = m.produtos?.nome ?? '—'
      const e = (mapa[m.produto_id] ??= { nome, entradas: 0, saidas: 0 })
      if (m.operacao === 'entrada') e.entradas += m.quantidade
      else if (m.operacao === 'saida') e.saidas += m.quantidade
    }
    movSaldo = Object.entries(mapa).map(([id, v]) => ({ ...v, saldo: saldoAtual[id] ?? 0 })).sort((a, b) => (b.entradas + b.saidas) - (a.entradas + a.saidas))
  }

  // ---------- Performance de Técnicos (OS) + resumo geral de serviços ----------
  let tecnicos: { nome: string; os: number; total: number; custo: number; lucro: number; concluidas: number }[] = []
  let osResumo = { total: 0, faturado: 0, custo: 0, lucro: 0, concluidas: 0 }
  let osPorStatus: { status: string; n: number; total: number }[] = []
  let tecnicosOpc: string[] = []
  let statusOsOpc: string[] = []
  if (aba === 'tecnicos') {
    // listas pros dropdowns (sobre TODAS as OS do período, não a leva filtrada)
    const todasOs = await fetchAll((from, to) => supabase.from('ordens_servico').select('tecnico_nome, status').gte('created_at', periodo.inicio).lte('created_at', periodo.fim).range(from, to))
    tecnicosOpc = [...new Set((todasOs ?? []).map((o) => o.tecnico_nome).filter(Boolean))].sort() as string[]
    statusOsOpc = [...new Set((todasOs ?? []).map((o) => o.status).filter(Boolean))].sort() as string[]
    const data = await fetchAll((from, to) => {
      let q = supabase.from('ordens_servico').select('tecnico_nome, status, total, custo')
        .gte('created_at', periodo.inicio).lte('created_at', periodo.fim)
      if (tec) q = q.ilike('tecnico_nome', `%${tec}%`)
      if (osstatus) q = q.eq('status', osstatus)
      return q.range(from, to)
    })
    const mapa: Record<string, { nome: string; os: number; total: number; custo: number; lucro: number; concluidas: number }> = {}
    const stMap: Record<string, { status: string; n: number; total: number }> = {}
    let totOS = 0, totF = 0, totCusto = 0, totConc = 0
    for (const o of (data ?? []) as { tecnico_nome: string | null; status: string | null; total: number | null; custo: number | null }[]) {
      const nome = o.tecnico_nome || 'Sem técnico'
      const t = (mapa[nome] ??= { nome, os: 0, total: 0, custo: 0, lucro: 0, concluidas: 0 })
      t.os++
      t.total += o.total ?? 0
      t.custo += o.custo ?? 0
      const s = (o.status ?? '').toLowerCase()
      const conc = s.includes('conclu') || s.includes('entreg') || s.includes('finaliz')
      if (conc) t.concluidas++
      const stKey = o.status || '—'
      const sm = (stMap[stKey] ??= { status: stKey, n: 0, total: 0 })
      sm.n++; sm.total += o.total ?? 0
      totOS++; totF += o.total ?? 0; totCusto += o.custo ?? 0; if (conc) totConc++
    }
    tecnicos = Object.values(mapa).map((t) => ({ ...t, lucro: t.total - t.custo })).sort((a, b) => b.total - a.total)
    osResumo = { total: totOS, faturado: totF, custo: totCusto, lucro: totF - totCusto, concluidas: totConc }
    osPorStatus = Object.values(stMap).sort((a, b) => b.n - a.n)
  }

  // ---------- Contatos (agenda) ----------
  let contatos: { nome: string; telefone: string; cidade: string; tipo: string }[] = []
  if (aba === 'contatos') {
    const data = await fetchAll((from, to) => supabase.from('pessoas').select('nome, telefone, celular, cidade, tipo').eq('ativo', true).order('nome').range(from, to))
    contatos = (data ?? []).map((p) => ({
      nome: p.nome as string, telefone: (p.celular as string) || (p.telefone as string) || '—',
      cidade: (p.cidade as string) || '—', tipo: (p.tipo as string) || '—',
    })).filter((p) => p.telefone !== '—')
  }

  // ---------- Fechamento de Caixa — Nível 1 (histórico dos caixas) ----------
  type CaixaFech = {
    id: string; status: string; loja: string; abriu: string; fechou: string | null
    operador: string; vendas: number; entradas: number; saidas: number
    esperado: number; contado: number | null; diferenca: number | null; dinV: number; troco: number
  }
  let caixasFech: CaixaFech[] = []
  let lojasFC: { id: string; nome: string }[] = []
  const lojaFC = lojaSel
  if (aba === 'fechamentocaixa' && !caixa) {
    const { data: lojas } = await supabase.from('lojas').select('id, nome').order('nome')
    lojasFC = lojas ?? []
    let qCx = supabase.from('caixas')
      .select('id, status, aberto_em, fechado_em, valor_abertura, valor_fechamento, loja_id, usuario_id')
      .gte('aberto_em', periodo.inicio).lte('aberto_em', periodo.fim).order('aberto_em', { ascending: false })
    if (lojaFC) qCx = qCx.eq('loja_id', lojaFC)
    const lista = (await qCx).data ?? []
    const cxIds = lista.map((c) => c.id as string)
    if (cxIds.length) {
      // Sem paginar, o .in(...) parava nas 1000 linhas do PostgREST e o total
      // vendido / dinheiro / esperado saíam MENORES que a realidade, calados.
      // Todo o resto deste arquivo já usa fetchAll; só o fechamento ficou de fora.
      const [vendasFC, movFC, perfisR, formasR] = await Promise.all([
        fetchAllIn<{ id: string; total: number | null; caixa_id: string | null }>(cxIds, (chunk, from, to) =>
          supabase.from('vendas').select('id, total, caixa_id').eq('status', 'concluida').in('caixa_id', chunk).range(from, to)),
        fetchAllIn<{ caixa_id: string; tipo: string; forma_pagamento: string | null; valor: number | null }>(cxIds, (chunk, from, to) =>
          supabase.from('movimentos_caixa').select('caixa_id, tipo, forma_pagamento, valor').in('caixa_id', chunk).range(from, to)),
        supabase.from('perfis').select('id, nome').in('id', [...new Set(lista.map((c) => c.usuario_id).filter(Boolean))] as string[]),
        supabase.from('formas_pagamento').select('id, nome, tipo'),
      ])
      const vendaIds = vendasFC.map((v) => v.id)
      const pags = await fetchAllIn<{ venda_id: string; forma_pagamento_id: string | null; valor: number | null }>(
        vendaIds, (chunk, from, to) =>
          supabase.from('pagamentos_venda').select('venda_id, forma_pagamento_id, valor').in('venda_id', chunk).range(from, to))
      const tipoForma: Record<string, string> = Object.fromEntries((formasR.data ?? []).map((f) => [f.id, f.tipo]))
      // Venda sem caixa_id fica FORA do mapa: sem isso ela viraria chave com valor
      // nulo e o pagamento dela cairia num bucket inexistente. Antes o tipo vinha
      // de .data solto e o caso passava despercebido.
      const vendaCaixa: Record<string, string> = Object.fromEntries(
        vendasFC.filter((v) => v.caixa_id).map((v) => [v.id, v.caixa_id as string]),
      )
      const nomePerfil: Record<string, string> = Object.fromEntries((perfisR.data ?? []).map((p) => [p.id, p.nome]))
      const nomeLoja: Record<string, string> = Object.fromEntries(lojasFC.map((l) => [l.id, l.nome]))
      type Agg = { vendas: number; dinV: number; ref: number; ret: number; dev: number; rec: number; refD: number; retD: number; devD: number; recD: number }
      const A: Record<string, Agg> = {}
      for (const id of cxIds) A[id] = { vendas: 0, dinV: 0, ref: 0, ret: 0, dev: 0, rec: 0, refD: 0, retD: 0, devD: 0, recD: 0 }
      for (const v of vendasFC) { const a = A[v.caixa_id ?? '']; if (a) a.vendas += v.total ?? 0 }
      for (const p of pags) { const cid = vendaCaixa[p.venda_id]; const a = cid ? A[cid] : null; if (a && tipoForma[p.forma_pagamento_id ?? ''] === 'dinheiro') a.dinV += p.valor ?? 0 }
      // movimentos_caixa guarda o NOME da forma (texto), não o id. Testar só
      // /dinheiro/i no texto divergia do X/Z do PDV, que resolve nome → tipo pela
      // tabela (pdv/operacao/page.tsx, tipoDoTexto): uma forma com tipo 'dinheiro'
      // e nome sem a palavra (ex. "Espécie") entrava na gaveta lá e não entrava
      // aqui — o esperado saía menor e o fechamento acusava SOBRA falsa. Mesma
      // regra dos dois lados: tabela primeiro, substring só como último recurso
      // (movimento antigo cuja forma foi renomeada/apagada).
      const tipoPorNome: Record<string, string> = Object.fromEntries(
        (formasR.data ?? []).map((f) => [String(f.nome ?? '').trim().toLowerCase(), (f.tipo as string) ?? 'outros']),
      )
      const ehDin = (f: string | null) => {
        const t = (f ?? '').trim().toLowerCase()
        return (tipoPorNome[t] ?? (t.includes('dinheiro') ? 'dinheiro' : 'outros')) === 'dinheiro'
      }
      for (const m of movFC) {
        const a = A[m.caixa_id]; if (!a) continue
        const val = m.valor ?? 0
        if (m.tipo === 'reforco') { a.ref += val; if (ehDin(m.forma_pagamento)) a.refD += val }
        else if (m.tipo === 'retirada') { a.ret += val; if (ehDin(m.forma_pagamento)) a.retD += val }
        else if (m.tipo === 'devolucao') { a.dev += val; if (ehDin(m.forma_pagamento)) a.devD += val }
        // RECEBIMENTO (fiado cobrado no balcão) faltava neste loop. lib/caixa.ts
        // grava esse movimento e, em dinheiro, é cédula que ENTROU na gaveta — mas
        // o esperado ignorava, então o fechamento acusava SOBRA do valor exato que
        // tinha sido cobrado, culpando quem fez tudo certo. É o buraco que o
        // cabeçalho do lib/caixa.ts diz ter fechado: o X/Z do PDV soma
        // (pdv/operacao/page.tsx, bloco "FIADO RECEBIDO"), esta tela não somava, e
        // as duas divergiam para o MESMO caixa.
        // Vale-crédito não infla a gaveta: registrarNoCaixa grava a forma
        // "Vale Crédito", que não passa em ehDin — entra só no total de entradas.
        else if (m.tipo === 'recebimento') { a.rec += val; if (ehDin(m.forma_pagamento)) a.recD += val }
      }
      caixasFech = lista.map((c) => {
        const a = A[c.id as string]
        const esperado = ((c.valor_abertura as number) ?? 0) + a.dinV + a.refD + a.recD - a.retD - a.devD
        const contado = c.status === 'fechado' ? ((c.valor_fechamento as number) ?? 0) : null
        return {
          id: c.id as string, status: c.status as string, loja: nomeLoja[c.loja_id as string] ?? '—',
          abriu: c.aberto_em as string, fechou: (c.fechado_em as string | null) ?? null,
          operador: c.usuario_id ? (nomePerfil[c.usuario_id as string] ?? '—') : '—',
          vendas: a.vendas, entradas: a.ref + a.rec, saidas: a.ret + a.dev,
          esperado, contado, dinV: a.dinV, troco: ((c.valor_abertura as number) ?? 0), diferenca: contado === null ? null : contado - esperado,
        }
      })
    }
  }

  // ---------- Fechamento de Caixa — Nível 2 (detalhe de um caixa) ----------
  let fcHeader: { loja: string; operador: string; abriu: string; fechou: string | null; valorAbertura: number; valorFechamento: number; obsAbertura: string | null } | null = null
  const fcMovs: MovDetalhe[] = []
  if (aba === 'fechamentocaixa' && caixa) {
    const { data: cx } = await supabase.from('caixas').select('loja_id, usuario_id, aberto_em, fechado_em, valor_abertura, valor_fechamento, obs_abertura').eq('id', caixa).maybeSingle()
    if (cx) {
      const [lojaR, perfR, vendasR, movR, formasR] = await Promise.all([
        cx.loja_id ? supabase.from('lojas').select('nome').eq('id', cx.loja_id as string).maybeSingle() : Promise.resolve({ data: null }),
        cx.usuario_id ? supabase.from('perfis').select('nome').eq('id', cx.usuario_id as string).maybeSingle() : Promise.resolve({ data: null }),
        supabase.from('vendas').select('id, numero, created_at, vendedor_nome, pessoas(nome)').eq('status', 'concluida').eq('caixa_id', caixa),
        supabase.from('movimentos_caixa').select('tipo, forma_pagamento, valor, created_at, motivo').eq('caixa_id', caixa),
        supabase.from('formas_pagamento').select('id, nome, tipo'),
      ])
      fcHeader = {
        loja: (lojaR.data as { nome: string } | null)?.nome ?? '—',
        operador: (perfR.data as { nome: string } | null)?.nome ?? '—',
        abriu: cx.aberto_em as string, fechou: (cx.fechado_em as string | null) ?? null,
        valorAbertura: Number((cx as { valor_abertura?: number }).valor_abertura) || 0,
        valorFechamento: Number((cx as { valor_fechamento?: number }).valor_fechamento) || 0,
        obsAbertura: (cx as { obs_abertura?: string | null }).obs_abertura ?? null,
      }
      const vendas = vendasR.data ?? []
      const vendaIds = vendas.map((v) => v.id as string)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const vendaById: Record<string, any> = Object.fromEntries(vendas.map((v) => [v.id, v]))
      // join aninhado pessoas(nome) volta objeto no runtime, array no tipo sem schema — aceita os dois
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const nomeCliente = (v: any) => { const p = v?.pessoas; if (!p) return null; return Array.isArray(p) ? (p[0]?.nome ?? null) : (p?.nome ?? null) }
      const [pagsRes, devsRes] = await Promise.all([
        vendaIds.length ? supabase.from('pagamentos_venda').select('venda_id, forma_pagamento_id, valor').in('venda_id', vendaIds) : Promise.resolve({ data: [] }),
        vendaIds.length ? supabase.from('devolucoes').select('venda_id, valor_total, tipo_credito, created_at').in('venda_id', vendaIds) : Promise.resolve({ data: [] }),
      ])
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const formaById: Record<string, { nome: string; tipo: string }> = Object.fromEntries((formasR.data ?? []).map((f: any) => [f.id, { nome: f.nome, tipo: f.tipo }]))
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const tipoByNome: Record<string, string> = Object.fromEntries((formasR.data ?? []).map((f: any) => [String(f.nome).toLowerCase(), f.tipo]))
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      for (const p of (pagsRes.data ?? []) as any[]) {
        const v = vendaById[p.venda_id]; if (!v) continue
        const f = formaById[p.forma_pagamento_id ?? ''] ?? { nome: 'Outra', tipo: 'outros' }
        fcMovs.push({ data: v.created_at, vendedor: v.vendedor_nome ?? null, movimentacao: 'Venda', rotulo: 'Venda #' + (v.numero ?? '?') + ' — ' + (nomeCliente(v) ?? 'Consumidor'), forma: f.nome, tipoForma: tipoLabel(f.tipo), valor: p.valor ?? 0 })
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      for (const m of (movR.data ?? []) as any[]) {
        if (m.tipo === 'devolucao') continue   // devolução vem da tabela devolucoes (completa)
        const rot = m.tipo === 'reforco' ? 'Reforço' : m.tipo === 'retirada' ? 'Retirada' : 'Recebimento'
        const sinal = m.tipo === 'retirada' ? -1 : 1
        const nomeFiado = m.motivo ? String(m.motivo).split(' — ').pop()?.trim() || '' : ''
        const rotuloMov = rot === 'Recebimento' ? (nomeFiado ? 'Recebimento — ' + nomeFiado : 'Recebimento') : rot === 'Retirada' ? 'Retirada (sangria)' : rot
        fcMovs.push({ data: m.created_at, vendedor: null, movimentacao: rot, rotulo: rotuloMov, forma: m.forma_pagamento ?? '—', tipoForma: tipoLabel(tipoByNome[String(m.forma_pagamento ?? '').toLowerCase()] ?? null), valor: sinal * (m.valor ?? 0) })
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      for (const d of (devsRes.data ?? []) as any[]) {
        const v = vendaById[d.venda_id]
        const cred = d.tipo_credito === 'dinheiro' ? 'Dinheiro' : 'Crédito'
        fcMovs.push({ data: d.created_at, vendedor: v?.vendedor_nome ?? null, movimentacao: 'Devolução', rotulo: 'Devolução — ' + (v ? (nomeCliente(v) ?? 'Consumidor') : 'Consumidor'), forma: cred, tipoForma: cred, valor: -(d.valor_total ?? 0) })
      }
      fcMovs.sort((a, b) => a.data.localeCompare(b.data))
    }
  }

  // ---------- Registro de Atividades (log) ----------
  let registros: { created_at: string; usuario_email: string | null; tipo_acao: string | null; contexto: unknown }[] = []
  let tiposAcaoOpc: string[] = []
  let registroPorUsuario: { usuario: string; n: number }[] = []
  if (aba === 'registro') {
    const { data: todasAtiv } = await supabase.from('logs_atividade').select('tipo_acao').gte('created_at', periodo.inicio).lte('created_at', periodo.fim).limit(2000)
    tiposAcaoOpc = [...new Set((todasAtiv ?? []).map((a) => a.tipo_acao).filter(Boolean))].sort() as string[]
    let qReg = supabase.from('logs_atividade').select('created_at, usuario_email, tipo_acao, contexto')
      .gte('created_at', periodo.inicio).lte('created_at', periodo.fim)
    if (usuario) qReg = qReg.ilike('usuario_email', `%${usuario}%`)  // 29/07: filtrar por usuário
    if (tipoacao) qReg = qReg.eq('tipo_acao', tipoacao)
    registros = (await qReg.order('created_at', { ascending: false }).limit(300)).data ?? []
    // total por usuário (quem fez quantas) — equipe: "quem fez e o total"
    const uMap: Record<string, number> = {}
    for (const r of registros) uMap[r.usuario_email || '—'] = (uMap[r.usuario_email || '—'] ?? 0) + 1
    registroPorUsuario = Object.entries(uMap).map(([usuario, n]) => ({ usuario, n })).sort((a, b) => b.n - a.n)
  }

  // Remanejo: peças no ESTOQUE (qtd > 0) que NÃO têm nada na LOJA da mesma loja.
  // É o que precisa ser mandado do depósito pro balcão (Petrópolis e Teresópolis).
  let remanejo: { loja: string; nome: string; codigo: string | null; quantidade: number }[] = []
  if (aba === 'remanejo') {
    const [depos, est, prods, lojas] = await Promise.all([
      fetchAll<{ id: string; nome: string; loja_id: string | null }>((f, t) => supabase.from('depositos').select('id, nome, loja_id').range(f, t)),
      fetchAll<{ produto_id: string; deposito_id: string; quantidade: number }>((f, t) => supabase.from('estoque').select('produto_id, deposito_id, quantidade').gt('quantidade', 0).range(f, t)),
      fetchAll<{ id: string; nome: string; codigo: string | null }>((f, t) => supabase.from('produtos').select('id, nome, codigo').range(f, t)),
      fetchAll<{ id: string; nome: string }>((f, t) => supabase.from('lojas').select('id, nome').range(f, t)),
    ])
    const depMap = new Map(depos.map((d) => [d.id, d]))
    const prodMap = new Map(prods.map((p) => [p.id, p]))
    const lojaMap = new Map(lojas.map((l) => [l.id, l.nome]))
    // produtos com qtd>0 na LOJA (depósito de nome com "loja") por loja
    const naLoja = new Set<string>()
    for (const e of est) {
      const dep = depMap.get(e.deposito_id)
      if (dep?.loja_id && (dep.nome ?? '').toLowerCase().includes('loja')) naLoja.add(e.produto_id + '|' + dep.loja_id)
    }
    for (const e of est) {
      const dep = depMap.get(e.deposito_id)
      if (!dep?.loja_id) continue
      if (!(dep.nome ?? '').toLowerCase().includes('estoque')) continue
      if (naLoja.has(e.produto_id + '|' + dep.loja_id)) continue
      const p = prodMap.get(e.produto_id)
      remanejo.push({ loja: lojaMap.get(dep.loja_id) ?? dep.loja_id, nome: p?.nome ?? e.produto_id, codigo: p?.codigo ?? null, quantidade: e.quantidade })
    }
    remanejo.sort((a, b) => a.loja.localeCompare(b.loja, 'pt-BR') || a.nome.localeCompare(b.nome, 'pt-BR'))
  }

  // dica: explicação em linguagem do dia a dia pras abas de nome técnico (aparece ao passar o mouse).
  // Só rótulo/tooltip — não muda id, cálculo nem URL.
  const categorias: { cat: string; abas: { id: string; label: string; dica?: string }[] }[] = [
    { cat: 'Financeiro', abas: [
      { id: 'financeiro', label: 'Lançamentos' }, { id: 'fluxo', label: 'Fluxo de Caixa' },
      { id: 'fechamentocaixa', label: 'Fechamento de Caixa' },
      { id: 'dre', label: 'DRE', dica: 'Resultado do período: quanto entrou de venda, quanto saiu de custo e o lucro que sobrou.' }, { id: 'inadimplencia', label: 'Inadimplência' },
      { id: 'comissoes', label: 'Comissões' }, { id: 'previsaocaixa', label: 'Previsão de Caixa' },
      { id: 'comparativo', label: 'Comparativo' },
    ] },
    { cat: 'Vendas', abas: [
      { id: 'vendas', label: 'Vendas' }, { id: 'lucro', label: 'Condensado', dica: 'Resumo por produto: quanto vendeu, o lucro e o estoque de cada um.' }, { id: 'produtos', label: 'Mais vendidos' },
      { id: 'abc', label: 'Curva ABC', dica: 'Quais produtos concentram a maior parte do faturamento (A = os que mais rendem, C = os que menos rendem).' }, { id: 'formas', label: 'Formas de pgto' }, { id: 'porloja', label: 'Por loja' },
      { id: 'porvendedor', label: 'Por vendedor' }, { id: 'itensvendedor', label: 'Itens por vendedor' },
      { id: 'periodicidade', label: 'Periodicidade', dica: 'Vendas por dia da semana — mostra quais dias vendem mais.' }, { id: 'precificacao', label: 'Precificação', dica: 'Lista de preços dos produtos.' },
      { id: 'pedidos', label: 'Pedidos' },
    ] },
    { cat: 'Compras', abas: [{ id: 'entradas', label: 'Entrada de Produtos' }] },
    { cat: 'Estoque', abas: [
      { id: 'estoque', label: 'Estoque e compra' }, { id: 'porfornecedor', label: 'Por fornecedor' },
      { id: 'inventario', label: 'Inventário' }, { id: 'movsaldo', label: 'Movimentações' },
      { id: 'remanejo', label: 'Remanejo', dica: 'Peças que estão no depósito (ESTOQUE) e ainda não foram mandadas pra LOJA.' },
      { id: 'imobilizado', label: 'Imobilizado', dica: 'Quanto dinheiro está parado em estoque, somado por categoria.' },
    ] },
    { cat: 'Serviços', abas: [{ id: 'tecnicos', label: 'Performance Técnicos' }] },
    { cat: 'Sistema', abas: [{ id: 'registro', label: 'Registro de Atividades' }] },
    { cat: 'Clientes', abas: [
      { id: 'rankclientes', label: 'Ranking de vendas' },
      { id: 'inativos', label: 'Inativos' }, { id: 'aniversarios', label: 'Aniversariantes' },
      { id: 'contatos', label: 'Contatos' },
    ] },
  ]

  // Cor de cada categoria = mesma cor da seção no menu lateral (COR_GRUPO do Sidebar):
  // Financeiro âmbar, Vendas esmeralda, Compras/Estoque violeta, Serviços laranja,
  // Sistema rosa, Clientes ciano. Acha a aba de relance sem ler tudo.
  const COR_CAT: Record<string, { label: string; pill: string; pillAtivo: string }> = {
    Financeiro: { label: 'text-amber-600', pill: 'bg-amber-50 text-amber-700 hover:bg-amber-100', pillAtivo: 'bg-amber-600 text-white shadow-sm' },
    Vendas: { label: 'text-emerald-600', pill: 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100', pillAtivo: 'bg-emerald-600 text-white shadow-sm' },
    Compras: { label: 'text-violet-600', pill: 'bg-violet-50 text-violet-700 hover:bg-violet-100', pillAtivo: 'bg-violet-600 text-white shadow-sm' },
    Estoque: { label: 'text-violet-600', pill: 'bg-violet-50 text-violet-700 hover:bg-violet-100', pillAtivo: 'bg-violet-600 text-white shadow-sm' },
    Serviços: { label: 'text-orange-600', pill: 'bg-orange-50 text-orange-700 hover:bg-orange-100', pillAtivo: 'bg-orange-600 text-white shadow-sm' },
    Sistema: { label: 'text-rose-600', pill: 'bg-rose-50 text-rose-700 hover:bg-rose-100', pillAtivo: 'bg-rose-600 text-white shadow-sm' },
    Clientes: { label: 'text-cyan-600', pill: 'bg-cyan-50 text-cyan-700 hover:bg-cyan-100', pillAtivo: 'bg-cyan-600 text-white shadow-sm' },
  }

  const Card = ({ label, valor, cor }: { label: string; valor: string; cor: string }) => (
    <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
      <p className="text-xs text-gray-500">{label}</p>
      <p className={`text-xl font-bold tabular-nums ${cor}`}>{valor}</p>
    </div>
  )
  const badgeABC = (c: string) => c === 'A' ? 'bg-green-100 text-green-700' : c === 'B' ? 'bg-yellow-100 text-yellow-700' : 'bg-gray-100 text-gray-500'

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <IconChart className="h-6 w-6 shrink-0 text-[#1B6CA8]" />
        <h2 className="text-2xl font-bold text-gray-900">Relatórios</h2>
        <Dica texto="Análises por período. Cada aba exporta CSV. Financeiro, fluxo de caixa, DRE, inadimplência, vendas, lucro, produtos, curva ABC e estoque." />
      </div>

      {/* Abas por categoria (estilo SIGE) */}
      <div className="space-y-2">
        {categorias.map((c) => {
          const cor = COR_CAT[c.cat] ?? { label: 'text-gray-400', pill: 'bg-gray-50 text-gray-500 hover:bg-gray-100 hover:text-gray-700', pillAtivo: 'bg-blue-600 text-white shadow-sm' }
          return (
            <div key={c.cat} className="flex flex-wrap items-center gap-1.5">
              <span className={`w-20 shrink-0 text-[11px] font-semibold uppercase tracking-wide ${cor.label}`}>{c.cat}</span>
              {c.abas.map((a) => (
                // prefetch={false}: são ~25 abas do mesmo relatório; pré-carregar todas
                // no load disparava ~25 requests RSC à toa. A troca de aba já tem skeleton
                // + barra de progresso, então continua fluida sem o prefetch em massa.
                <Link key={a.id} prefetch={false} href={`/painel/relatorios?aba=${a.id}&de=${dataInicio}&ate=${dataFim}`}
                  title={a.dica}
                  className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${aba === a.id ? cor.pillAtivo : cor.pill}`}>
                  {a.label}
                </Link>
              ))}
            </div>
          )
        })}
      </div>

      {/* Filtros do relatório — painel Busca Avançada colapsável (equipe/SIGE) */}
      <BuscaAvancada ativo={!!((loja && loja !== 'todas') || vendedor || forma || cliente || vstatus || vnum || vmin || vmax || usuario || caixa)}>
      <form method="GET" className="flex flex-wrap gap-3 items-end">
        <input type="hidden" name="aba" value={aba} />
        <div>
          <label className="mb-1 block text-xs font-medium text-gray-600">De</label>
          <input name="de" type="date" defaultValue={dataInicio} className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-gray-600">Até</label>
          <input name="ate" type="date" defaultValue={dataFim} className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
        </div>
        {aba === 'fechamentocaixa' && !caixa && (
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600">Loja</label>
            <select name="loja" defaultValue={lojaEfetiva} className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
              <option value="todas">Todas</option>
              {lojasFC.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}
            </select>
          </div>
        )}
        {abasComLoja.includes(aba) && (
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600">Loja</label>
            <select name="loja" defaultValue={lojaEfetiva} className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
              <option value="todas">Todas</option>
              {(lojasAll ?? []).map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}
            </select>
          </div>
        )}
        {['lucro', 'produtos', 'abc'].includes(aba) && (
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600">Ordenar</label>
            <select name="ordem" defaultValue={ordem ?? 'faturado'} className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
              <option value="faturado">Mais vendido</option>
              <option value="nome">Nome (A–Z)</option>
              <option value="lucro">Maior lucro</option>
              <option value="qtd">Mais peças</option>
            </select>
          </div>
        )}
        {aba === 'registro' && (
          <>
            <div>
              <label className="mb-1 block text-xs font-medium text-gray-600">Usuário</label>
              <input name="usuario" defaultValue={usuario ?? ''} placeholder="e-mail do usuário…"
                className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-gray-600">Tipo de ação</label>
              <select name="tipoacao" defaultValue={tipoacao ?? ''} className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                <option value="">Todas</option>
                {tiposAcaoOpc.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
          </>
        )}
        {aba === 'tecnicos' && (
          <>
            <div>
              <label className="mb-1 block text-xs font-medium text-gray-600">Técnico</label>
              <select name="tec" defaultValue={tec ?? ''} className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                <option value="">Todos</option>
                {tecnicosOpc.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-gray-600">Status</label>
              <select name="osstatus" defaultValue={osstatus ?? ''} className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                <option value="">Todos</option>
                {statusOsOpc.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          </>
        )}
        {aba === 'lucro' && (
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600">Categoria</label>
            <select name="catprod" defaultValue={catprod ?? ''} className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
              <option value="">Todas</option>
              {catsCond.map((c) => <option key={c.cod} value={c.cod}>{c.nome}</option>)}
            </select>
          </div>
        )}
        {aba === 'vendas' && (
          <>
            <div>
              <label className="mb-1 block text-xs font-medium text-gray-600">Vendedor</label>
              <select name="vendedor" defaultValue={vendedor ?? ''} className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                <option value="">Todos</option>
                {vendedoresVendas.map((nm) => <option key={nm} value={nm}>{nm}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-gray-600">Forma</label>
              <select name="forma" defaultValue={forma ?? ''} className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                <option value="">Todas</option>
                {formasVendas.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-gray-600">Cliente</label>
              <input name="cliente" defaultValue={cliente ?? ''} placeholder="nome…" className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-gray-600">Status</label>
              <select name="vstatus" defaultValue={vstatus ?? ''} className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                <option value="">Todos</option>
                {statusVendas.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-gray-600">Nº</label>
              <input name="vnum" defaultValue={vnum ?? ''} placeholder="nº" className="w-24 rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-gray-600">Valor de</label>
              <input name="vmin" type="number" step="0.01" defaultValue={vmin ?? ''} placeholder="0,00" className="w-28 rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-gray-600">Valor até</label>
              <input name="vmax" type="number" step="0.01" defaultValue={vmax ?? ''} placeholder="0,00" className="w-28 rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
          </>
        )}
        <button type="submit" className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50 transition">Filtrar</button>
      </form>
      </BuscaAvancada>

      {/* ---------------- Financeiro ---------------- */}
      {aba === 'financeiro' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <Card label="A Receber" valor={fmt(totalReceber)} cor="text-green-600" />
            <Card label="A Pagar" valor={fmt(totalPagar)} cor="text-red-500" />
            <Card label="Saldo" valor={fmt(totalReceber - totalPagar)} cor={totalReceber - totalPagar >= 0 ? 'text-blue-600' : 'text-red-500'} />
          </div>
          <div className="flex justify-end">
            <ExportCsvLazy aba="financeiro" periodo={{ de: dataInicio, ate: dataFim }} filename={`financeiro_${dataInicio}_${dataFim}.csv`}
              cols={[{ key: 'descricao', label: 'Descrição' }, { key: 'pessoa_nome', label: 'Pessoa' }, { key: 'data_vencimento', label: 'Vencimento' }, { key: 'valor', label: 'Valor', money: true }, { key: 'tipo', label: 'Tipo' }, { key: 'status', label: 'Status' }]} />
          </div>
          {lancamentos.length > AMOSTRA && <p className="mb-2 text-[11px] text-gray-400">Mostrando {AMOSTRA} de {lancamentos.length} — exporte o CSV pra lista completa.</p>}
          <Tabela vazio={lancamentos.length === 0} vazioMsg="Nenhum lançamento no período."
            head={['Descrição', 'Pessoa', 'Vencimento', 'Valor', 'Tipo', 'Status']} alinhas={['l', 'l', 'l', 'r', 'c', 'c']}>
            {lancamentos.slice(0, AMOSTRA).map((l, i) => (
              <tr key={i} className="hover:bg-blue-50/60">
                <td className="px-4 py-3 text-sm text-gray-800">{l.descricao || '—'}</td>
                <td className="px-4 py-3 text-sm text-gray-500">{l.pessoa_nome || '—'}</td>
                <td className="px-4 py-3 text-sm text-gray-500">{l.data_vencimento ? formatDate(l.data_vencimento) : '—'}</td>
                <td className="px-4 py-3 text-sm text-right font-medium text-gray-800">{fmt(l.valor)}</td>
                <td className="px-4 py-3 text-center"><span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${l.tipo === 'receber' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-600'}`}>{l.tipo}</span></td>
                <td className="px-4 py-3 text-center"><span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${l.status === 'pago' ? 'bg-gray-100 text-gray-500' : 'bg-yellow-100 text-yellow-700'}`}>{l.status}</span></td>
              </tr>
            ))}
          </Tabela>
        </div>
      )}

      {/* ---------------- Fechamento de Caixa — Nível 1 ---------------- */}
      {aba === 'fechamentocaixa' && !caixa && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Card label="Fechamentos" valor={String(caixasFech.filter((c) => c.status === 'fechado').length)} cor="text-gray-800" />
            <Card label="Total vendido" valor={fmt(caixasFech.reduce((s, c) => s + c.vendas, 0))} cor="text-blue-600" />
            <Card label="Entrou (reforços)" valor={fmt(caixasFech.reduce((s, c) => s + c.entradas, 0))} cor="text-green-600" />
            <Card label="Saiu (retiradas/devol.)" valor={fmt(caixasFech.reduce((s, c) => s + c.saidas, 0))} cor="text-red-500" />
          </div>
          <Tabela vazio={caixasFech.length === 0} vazioMsg="Nenhum caixa no período."
            head={['Loja', 'Abriu', 'Fechou', 'Vendas', 'Troco', 'Vendas no dinheiro − troco', 'Diferença', '']}
            alinhas={['l', 'l', 'l', 'r', 'r', 'r', 'r', 'c']}>
            {caixasFech.map((c) => (
              <tr key={c.id} className="hover:bg-blue-50/60">
                <td className="px-4 py-3 text-sm font-medium text-gray-800">{c.loja}{c.status !== 'fechado' && <span className="ml-1.5 rounded-full bg-green-100 px-1.5 py-0.5 text-[10px] font-semibold text-green-700">aberto</span>}</td>
                <td className="px-4 py-3 text-sm text-gray-500">{dtBR(c.abriu)}</td>
                <td className="px-4 py-3 text-sm text-gray-500">{c.fechou ? dtBR(c.fechou) : '—'}</td>
                <td className="px-4 py-3 text-sm text-right font-medium text-gray-800">{fmt(c.vendas)}</td>
                <td className="px-4 py-3 text-sm text-right text-gray-600">{fmt(c.troco)}</td>
                <td className="px-4 py-3 text-sm text-right text-gray-600">{fmt(c.esperado - c.troco)}</td>
                <td className="px-4 py-3 text-sm text-right">{c.diferenca === null ? '—' : <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${Math.abs(c.diferenca) < 0.01 ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-600'}`}>{c.diferenca < 0 ? '−' : ''}{fmt(Math.abs(c.diferenca))}</span>}</td>
                <td className="px-4 py-3 text-center"><Link prefetch={false} href={`/painel/relatorios?aba=fechamentocaixa&de=${dataInicio}&ate=${dataFim}&loja=${loja ?? 'todas'}&caixa=${c.id}`} className="text-sm font-medium text-blue-600 hover:underline">ver ▸</Link></td>
              </tr>
            ))}
          </Tabela>
        </div>
      )}

      {/* ---------------- Fechamento de Caixa — Nível 2 (detalhe) ---------------- */}
      {aba === 'fechamentocaixa' && caixa && (
        fcHeader
          ? <FechamentoDetalhe header={fcHeader} movimentos={fcMovs} voltarHref={`/painel/relatorios?aba=fechamentocaixa&de=${dataInicio}&ate=${dataFim}&loja=${loja ?? 'todas'}`} />
          : <p className="rounded-xl border border-gray-200 bg-white p-6 text-center text-sm text-gray-400">Caixa não encontrado.</p>
      )}

      {aba === 'rankclientes' && (
        <RankingBox titulo="Ranking de vendas — clientes que mais compraram" filename={`ranking_clientes_${dataInicio}_${dataFim}.csv`}
          cols={[{ key: 'nome', label: 'Cliente' }, { key: 'qtd', label: 'Compras' }, { key: 'total', label: 'Total', money: true }]}
          rows={asRows(rankClientes)} head={['Cliente', 'Compras', 'Total']}>
          {rankClientes.slice(0, 50).map((c, i) => (
            <tr key={i} className="hover:bg-blue-50/60">
              <td className="px-4 py-3 text-sm font-medium text-gray-800">{c.nome}</td>
              <td className="px-4 py-3 text-sm text-right text-gray-600">{c.qtd}</td>
              <td className="px-4 py-3">
                <div className="flex items-center justify-end gap-2">
                  <div className="w-20 shrink-0"><Barra frac={c.total / maxCli} cor="#F47920" /></div>
                  <span className="text-sm font-semibold text-gray-800">{fmt(c.total)}</span>
                </div>
              </td>
            </tr>
          ))}
        </RankingBox>
      )}

      {aba === 'registro' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <Card label="Atividades" valor={String(registros.length)} cor="text-gray-800" />
            <Card label="Usuários" valor={String(registroPorUsuario.length)} cor="text-blue-600" />
            <Card label="Tipos de ação" valor={String(new Set(registros.map((r) => r.tipo_acao)).size)} cor="text-gray-800" />
          </div>
          {registroPorUsuario.length > 0 && (
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-400">Quem fez (total por usuário)</p>
              <div className="flex flex-wrap gap-2">
                {registroPorUsuario.map((u) => (
                  <span key={u.usuario} className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-1.5 text-sm text-gray-600">{u.usuario}: <b className="text-gray-800">{u.n}</b></span>
                ))}
              </div>
            </div>
          )}
          <div className="flex justify-end">
            <ExportCsv filename={`atividades_${dataInicio}_${dataFim}.csv`}
              cols={[{ key: 'created_at', label: 'Quando' }, { key: 'usuario_email', label: 'Usuário' }, { key: 'tipo_acao', label: 'Ação' }]}
              rows={asRows(registros)} />
          </div>
          <Tabela vazio={registros.length === 0} vazioMsg="Nenhuma atividade no período (o log grava a partir das ações reais)."
            head={['Quando', 'Usuário', 'Ação', 'Detalhe']} alinhas={['l', 'l', 'l', 'l']}>
            {registros.map((r, i) => (
              <tr key={i} className="hover:bg-blue-50/60">
                <td className="px-4 py-3 text-sm text-gray-500 whitespace-nowrap">{dtBR(r.created_at)}</td>
                <td className="px-4 py-3 text-sm text-gray-600">{r.usuario_email ?? '—'}</td>
                <td className="px-4 py-3 text-sm"><span className="rounded bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-600">{acaoLabel[r.tipo_acao ?? ''] ?? r.tipo_acao ?? '—'}</span></td>
                <td className="px-4 py-3 text-sm text-gray-500">{ctxTexto(r.contexto as Record<string, unknown> | null)}</td>
              </tr>
            ))}
          </Tabela>
        </div>
      )}

      {/* ---------------- Fluxo de Caixa ---------------- */}
      {aba === 'fluxo' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <Card label="Entradas (dinheiro que entrou)" valor={fmt(fluxoEntradas)} cor="text-green-600" />
            <Card label="Saídas (dinheiro que saiu)" valor={fmt(fluxoSaidas)} cor="text-red-500" />
            <Card label="Saldo do período" valor={fmt(fluxoEntradas - fluxoSaidas)} cor={fluxoEntradas - fluxoSaidas >= 0 ? 'text-blue-600' : 'text-red-500'} />
          </div>
          <p className="text-[11px] text-gray-400">Dinheiro de verdade, não faturamento. <b>Entradas</b> = o que a venda recebeu (dinheiro, PIX, cartão — o líquido que cai pra loja) + dívida antiga paga no dia. Fiado e vale-crédito <b>não</b> entram: fiado só conta no dia em que o cliente paga. <b>Saídas</b> = contas a pagar quitadas + devolução em dinheiro.</p>
          <FluxoChart dados={fluxo} />
          <div className="flex justify-end">
            <ExportCsv filename={`fluxo_caixa_${dataInicio}_${dataFim}.csv`}
              cols={[{ key: 'dia', label: 'Dia' }, { key: 'entrada', label: 'Entradas', money: true }, { key: 'saida', label: 'Saídas', money: true }, { key: 'saldo', label: 'Saldo', money: true }, { key: 'acumulado', label: 'Acumulado', money: true }]}
              rows={asRows(fluxo)} />
          </div>
          <Tabela vazio={fluxo.length === 0} vazioMsg="Sem movimento no período."
            head={['Dia', 'Entradas', 'Saídas', 'Saldo', 'Acumulado']} alinhas={['l', 'r', 'r', 'r', 'r']}>
            {fluxo.map((f) => (
              <tr key={f.dia} className="hover:bg-blue-50/60">
                <td className="px-4 py-3 text-sm text-gray-600">{formatDate(f.dia)}</td>
                <td className="px-4 py-3 text-sm text-right text-green-600">{fmt(f.entrada)}</td>
                <td className="px-4 py-3 text-sm text-right text-red-500">{fmt(f.saida)}</td>
                <td className={`px-4 py-3 text-sm text-right font-medium ${f.saldo >= 0 ? 'text-gray-800' : 'text-red-500'}`}>{fmt(f.saldo)}</td>
                <td className={`px-4 py-3 text-sm text-right font-semibold ${f.acumulado >= 0 ? 'text-blue-600' : 'text-red-500'}`}>{fmt(f.acumulado)}</td>
              </tr>
            ))}
          </Tabela>
        </div>
      )}

      {/* ---------------- DRE ---------------- */}
      {aba === 'dre' && (
        <div className="space-y-6">
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-1 rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
            {/* A CONTA ABERTA: o dono tem que poder conferir cada linha, não só o
                resultado. Antes o DRE mostrava "receita" e "custo" já líquidos de
                devolução — o número mudava e não havia como ver de onde vinha. */}
            <LinhaDRE label="Receita de vendas (bruta)" valor={dreReceitaBruta} cor="text-gray-800" />
            <LinhaDRE label="(−) Devoluções (dinheiro/crédito que voltou ao cliente)" valor={-dreDevolucoes} cor="text-rose-500" />
            <div className="my-1 border-t border-gray-100" />
            <LinhaDRE label="Receita de vendas (líquida)" valor={dreReceita} cor="text-gray-800" />
            <LinhaDRE label="(−) Custo das peças vendidas (bruto)" valor={-dreCmvBruto} cor="text-orange-500" />
            <LinhaDRE label="(+) Custo das peças devolvidas que voltaram ao estoque" valor={dreCustoDevolvido} cor="text-emerald-600" />
            <LinhaDRE label="(−) Custo das peças vendidas (líquido)" valor={-dreCmv} cor="text-orange-500" />
            <div className="my-1 border-t border-gray-100" />
            <LinhaDRE label="(=) Lucro bruto" valor={dreLucroBruto} cor={dreLucroBruto >= 0 ? 'text-green-600' : 'text-red-500'} bold />
            <LinhaDRE label="(−) Despesas (contas a pagar)" valor={-dreDespesas} cor="text-red-500" />
            <div className="my-1 border-t-2 border-gray-200" />
            <LinhaDRE label="(=) Resultado do período" valor={dreResultado} cor={dreResultado >= 0 ? 'text-blue-600' : 'text-red-600'} bold big />
            <p className="pt-3 text-[11px] text-gray-500">
              <b>Régua da devolução</b> (docs/mapa/regra-perda-e-devolucao.md): devolução com reembolso, crédito
              ou cancelamento de fiado <b>sai da receita</b>; devolução <b>sem reembolso</b> não sai (a loja ficou
              com o dinheiro). No custo, só volta o das peças que <b>voltaram ao estoque</b> ({dreItensDevolvidos} peça(s) no
              período) — peça que foi para o fornecedor ou virou avaria continua no resultado.
            </p>
            {Object.keys(devolucaoPorMotivo).length > 0 && (
              <div className="mt-3 rounded-lg bg-gray-50 p-3">
                <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-500">De onde vem a devolução</p>
                <table className="w-full text-[11px]">
                  <tbody>
                    {Object.entries(devolucaoPorMotivo).sort((a, b) => b[1].valor - a[1].valor).map(([motivo, v]) => (
                      <tr key={motivo} className="border-t border-gray-100 first:border-0">
                        <td className="py-1 pr-2 text-gray-600">{motivo}</td>
                        <td className="py-1 pr-2 text-right tabular-nums text-gray-500">{v.pecas} peça(s)</td>
                        <td className={`py-1 text-right tabular-nums font-semibold ${v.entraNaReceita ? 'text-rose-600' : 'text-gray-400'}`}>{formatBRL(v.valor)}</td>
                        <td className="w-24 py-1 pl-2 text-right text-[10px] text-gray-400">{v.entraNaReceita ? 'sai da receita' : 'fica na receita'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {dreComprasMercadoria > 0 && (
              <p className="pt-3 text-[11px] text-gray-500">
                Fora do resultado: <b>{formatBRL(dreComprasMercadoria)}</b> de compra de mercadoria paga no período — é
                estoque, já contado no custo das peças vendidas.
              </p>
            )}
            <p className="pt-2 text-[11px] text-gray-400">Receita e custo das peças pela data da venda; despesas pelo vencimento no período. O custo usa o <b>custo travado na venda</b> (o preço de custo do cadastro só entra em venda antiga que não tem o valor travado) — mexer no cadastro hoje não muda o resultado de ontem.</p>
          </div>
          <div className="flex items-center justify-center rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
            {dreReceita > 0 ? (
              <Donut
                centro={`${((dreResultado / dreReceita) * 100).toFixed(0)}%`}
                centroLabel="resultado"
                slices={[
                  { label: 'Custo das peças', valor: dreCmv, cor: '#F47920' },
                  { label: 'Despesas', valor: dreDespesas, cor: '#ef4444' },
                  { label: dreResultado >= 0 ? 'Resultado' : 'Prejuízo', valor: dreResultado, cor: dreResultado >= 0 ? '#1B6CA8' : '#dc2626' },
                ]}
              />
            ) : <p className="text-sm text-gray-400">Sem receita no período.</p>}
          </div>
        </div>

        {despesasPorCategoria.length > 0 && (
          <div>
            <h3 className="mb-2 font-semibold text-gray-800">Despesas por categoria</h3>
            <Tabela vazio={false} head={['Categoria', 'Valor', '%']} alinhas={['l', 'r', 'r']}>
              {despesasPorCategoria.map((d, i) => (
                <tr key={i} className="hover:bg-blue-50/60">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <div className="w-24 shrink-0"><Barra frac={dreDespesas > 0 ? d.valor / dreDespesas : 0} cor="#ef4444" /></div>
                      <span className="text-sm font-medium text-gray-800">{d.categoria}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right text-sm font-semibold text-red-500">{fmt(d.valor)}</td>
                  <td className="px-4 py-3 text-right text-sm text-gray-500">{dreDespesas > 0 ? ((d.valor / dreDespesas) * 100).toFixed(0) : 0}%</td>
                </tr>
              ))}
            </Tabela>
          </div>
        )}
        </div>
      )}

      {/* ---------------- Inadimplência ---------------- */}
      {aba === 'inadimplencia' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <Card label="Total em atraso" valor={fmt(totalInad)} cor="text-red-600" />
            <Card label="Clientes devendo" valor={String(inadimplentes.length)} cor="text-gray-800" />
            <Card label="Títulos vencidos" valor={String(inadimplentes.reduce((s, i) => s + i.titulos, 0))} cor="text-gray-800" />
          </div>
          <p className="text-[11px] text-gray-400">Fiado (a receber) com vencimento passado e ainda não quitado. Independe do filtro de período.</p>
          <div className="flex justify-end">
            <ExportCsv filename={`inadimplentes_${dataFim}.csv`}
              cols={[{ key: 'pessoa', label: 'Cliente' }, { key: 'telefone', label: 'Telefone' }, { key: 'titulos', label: 'Títulos' }, { key: 'diasAtraso', label: 'Dias atraso' }, { key: 'emAberto', label: 'Em aberto', money: true }]}
              rows={asRows(inadimplentes)} />
          </div>
          <Tabela vazio={inadimplentes.length === 0} vazioMsg="Ninguém em atraso. 🎉"
            head={['Cliente', 'Contato', 'Títulos', 'Atraso (dias)', 'Em aberto']} alinhas={['l', 'l', 'r', 'r', 'r']}>
            {inadimplentes.map((c, i) => {
              const zap = (c.telefone || '').replace(/\D/g, '')
              const zapLink = zap.length >= 10 ? `https://wa.me/55${zap}?text=${encodeURIComponent(`Oi ${c.pessoa}, tudo bem? Passando pra lembrar do seu fiado na TecnoCell: ${fmt(c.emAberto)} em aberto. Quando puder acertar, agradeço! 😊`)}` : null
              return (
                <tr key={i} className="hover:bg-blue-50/60">
                  <td className="px-4 py-3 text-sm font-medium text-gray-800">{c.pessoa}</td>
                  <td className="px-4 py-3 text-sm">
                    {c.telefone ? (
                      zapLink
                        ? <a href={zapLink} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg bg-green-50 px-2 py-1 text-xs font-medium text-green-700 hover:bg-green-100 transition">💬 {c.telefone}</a>
                        : <span className="text-gray-600">{c.telefone}</span>
                    ) : <span className="text-gray-300">—</span>}
                  </td>
                  <td className="px-4 py-3 text-sm text-right text-gray-600">{c.titulos}</td>
                  <td className={`px-4 py-3 text-sm text-right font-medium ${c.diasAtraso > 30 ? 'text-red-600' : 'text-orange-500'}`}>{c.diasAtraso}</td>
                  <td className="px-4 py-3 text-sm text-right font-semibold text-red-600">{fmt(c.emAberto)}</td>
                </tr>
              )
            })}
          </Tabela>
        </div>
      )}

      {/* ---------------- Vendas ---------------- */}
      {aba === 'vendas' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <Card label="Vendas brutas" valor={fmt(totalVendasLista)} cor="text-gray-800" />
            <Card label="(−) Devoluções" valor={fmt(totalDevolucoesPeriodo)} cor="text-red-500" />
            <Card label="Vendas líquidas" valor={fmt(totalVendasLista - totalDevolucoesPeriodo)} cor="text-blue-600" />
            <Card label="Nº de Vendas" valor={String(vendasLista.length)} cor="text-gray-800" />
            <Card label="Ticket Médio" valor={vendasLista.length > 0 ? fmt(totalVendasLista / vendasLista.length) : 'R$ 0,00'} cor="text-gray-800" />
          </div>
          {resumoFormas.length > 0 && (
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-400">Resumo por forma de pagamento</p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {resumoFormas.map((f) => (
                  <div key={f.nome} className="rounded-xl border border-gray-100 bg-white px-4 py-3">
                    <p className="truncate text-xs font-medium text-gray-500" title={f.nome}>{f.nome}</p>
                    <p className="mt-0.5 text-lg font-bold text-gray-800">{fmt(f.total)}</p>
                    <p className="text-[11px] text-gray-400">{f.qtd} pagamento{f.qtd === 1 ? '' : 's'}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <ImprimirVendas vendas={vendasLista.map((v) => ({ numero: v.numero, data: v.created_at, cliente: v.cliente_nome, vendedor: v.vendedor_nome, forma: v.forma_nome, desconto: v.desconto, total: v.total, devolvido: v.devolvido }))} de={dataInicio} ate={dataFim} />
            <ExportCsv filename={`vendas_${dataInicio}_${dataFim}.csv`}
              cols={[{ key: 'numero', label: 'Nº' }, { key: 'created_at', label: 'Data' }, { key: 'cliente_nome', label: 'Cliente' }, { key: 'vendedor_nome', label: 'Vendedor' }, { key: 'forma_nome', label: 'Forma' }, { key: 'desconto', label: 'Desconto', money: true }, { key: 'total', label: 'Total', money: true }, { key: 'devolvido', label: 'Devolução', money: true }, { key: 'status', label: 'Status' }]}
              rows={asRows(vendasLista)} />
          </div>
          {vendasLista.length > 200 && <p className="mb-1 text-xs text-gray-400">Mostrando 200 de {vendasLista.length} vendas — baixe o CSV pra ver todas.</p>}
          <Tabela vazio={vendasLista.length === 0} vazioMsg="Nenhuma venda no período."
            head={['Nº', 'Data', 'Cliente', 'Vendedor', 'Forma', 'Desconto', 'Total', 'Devolução', 'Status']} alinhas={['l', 'l', 'l', 'l', 'l', 'r', 'r', 'r', 'c']}>
            {vendasLista.slice(0, 200).map((v) => (
              <tr key={v.id} className="hover:bg-blue-50/60">
                <td className="px-4 py-3 text-sm text-gray-500">{v.numero ?? '—'}</td>
                <td className="px-4 py-3 text-sm text-gray-600">{new Date(v.created_at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}</td>
                <td className="px-4 py-3 text-sm text-gray-700">{v.cliente_nome ?? '—'}</td>
                <td className="px-4 py-3 text-sm text-gray-700">{v.vendedor_nome ?? '—'}</td>
                <td className="px-4 py-3 text-sm text-gray-500">{v.forma_nome ?? '—'}</td>
                <td className="px-4 py-3 text-sm text-right text-red-500">{fmt(v.desconto ?? 0)}</td>
                <td className="px-4 py-3 text-sm text-right font-semibold text-gray-800">{fmt(v.total)}</td>
                <td className="px-4 py-3 text-sm text-right font-semibold text-red-500">{v.devolvido > 0 ? '−' + fmt(v.devolvido) : '—'}</td>
                <td className="px-4 py-3 text-center"><span className="inline-flex rounded-full px-2 py-0.5 text-xs font-medium bg-green-100 text-green-700">{v.status}</span></td>
              </tr>
            ))}
          </Tabela>
        </div>
      )}

      {/* ---------------- Lucro ---------------- */}
      {aba === 'lucro' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
            <Card label="Qtd vendida" valor={String(condTotais.qtd)} cor="text-gray-800" />
            <Card label="Faturado" valor={fmt(condTotais.faturado)} cor="text-blue-600" />
            <Card label="Custo" valor={fmt(condTotais.custo)} cor="text-orange-500" />
            <Card label="Lucro" valor={fmt(condTotais.lucro)} cor={condTotais.lucro >= 0 ? 'text-green-600' : 'text-red-500'} />
            <Card label="Margem" valor={`${condTotais.faturado > 0 ? (condTotais.lucro / condTotais.faturado * 100).toFixed(1) : '0'}%`} cor="text-gray-800" />
          </div>
          <p className="text-[11px] text-gray-400">Condensado por produto (equipe): faturamento, custo, lucro e estoque por depósito. Filtre por loja, categoria e período. Custo = preço de custo atual × qtd vendida.</p>
          <div className="flex justify-end">
            <ExportCsv filename={`condensado_${dataInicio}_${dataFim}.csv`}
              cols={[{ key: 'nome', label: 'Produto' }, { key: 'codigo', label: 'Código' }, { key: 'marca', label: 'Marca' }, { key: 'fornecedor', label: 'Fornecedor' }, { key: 'qtd', label: 'Qtd Vendida' }, { key: 'precoCusto', label: 'Preço Custo', money: true }, { key: 'custo', label: 'Custo das Vendas', money: true }, { key: 'faturado', label: 'Faturado', money: true }, { key: 'lucro', label: 'Lucro', money: true }, { key: 'margem', label: 'Lucro %' }, ...depositosCond.map((d) => ({ key: `dep_${d.id}`, label: d.nome })), { key: 'estoqueTotal', label: 'Estoque Total' }, { key: 'valorEstoque', label: 'Valor em Estoque', money: true }]}
              rows={condensado.map((r) => ({ nome: r.nome, codigo: r.codigo, marca: r.marca, fornecedor: r.fornecedor, qtd: r.qtd, precoCusto: r.precoCusto, custo: r.custo, faturado: r.faturado, lucro: r.lucro, margem: r.margem.toFixed(1), ...Object.fromEntries(depositosCond.map((d) => [`dep_${d.id}`, r.estoquePorDep[d.id] ?? 0])), estoqueTotal: r.estoqueTotal, valorEstoque: r.valorEstoque }))} />
          </div>
          {condensado.length > 200 && <p className="mb-1 text-xs text-gray-400">Mostrando 200 de {condensado.length} produtos — baixe o CSV pra ver todos.</p>}
          <Tabela vazio={condensado.length === 0} vazioMsg="Sem vendas concluídas no período/filtro."
            head={['Produto', 'Cód.', 'Marca', 'Fornecedor', 'Qtd', 'Custo un.', 'Custo', 'Faturado', 'Lucro', 'Margem', ...depositosCond.map((d) => d.nome), 'Est. Total', 'Vlr Estoque']}
            alinhas={['l', 'l', 'l', 'l', 'r', 'r', 'r', 'r', 'r', 'r', ...depositosCond.map(() => 'r' as const), 'r', 'r']}>
            {condensado.slice(0, 200).map((r, i) => (
              <tr key={i} className="hover:bg-blue-50/60">
                <td className="px-3 py-2 text-sm font-medium text-gray-800">{r.nome}</td>
                <td className="px-3 py-2 text-sm text-gray-500 tabular-nums">{r.codigo ?? '—'}</td>
                <td className="px-3 py-2 text-sm text-gray-500">{r.marca ?? '—'}</td>
                <td className="px-3 py-2 text-sm text-gray-500">{r.fornecedor ?? '—'}</td>
                <td className="px-3 py-2 text-sm text-right text-gray-700">{r.qtd}</td>
                <td className="px-3 py-2 text-sm text-right text-gray-500">{fmt(r.precoCusto)}</td>
                <td className="px-3 py-2 text-sm text-right text-orange-500">{fmt(r.custo)}</td>
                <td className="px-3 py-2 text-sm text-right text-blue-600">{fmt(r.faturado)}</td>
                <td className={`px-3 py-2 text-sm text-right font-semibold ${r.lucro >= 0 ? 'text-green-600' : 'text-red-500'}`}>{fmt(r.lucro)}</td>
                <td className="px-3 py-2 text-sm text-right text-gray-600">{r.margem.toFixed(1)}%</td>
                {depositosCond.map((d) => <td key={d.id} className="px-3 py-2 text-sm text-right text-gray-500 tabular-nums">{r.estoquePorDep[d.id] ?? 0}</td>)}
                <td className="px-3 py-2 text-sm text-right font-medium text-gray-700 tabular-nums">{r.estoqueTotal}</td>
                <td className="px-3 py-2 text-sm text-right text-gray-500">{fmt(r.valorEstoque)}</td>
              </tr>
            ))}
            {condensado.length > 0 && (
              <tr className="bg-gray-50 font-bold border-t-2 border-gray-200">
                <td className="px-3 py-2 text-sm text-gray-800" colSpan={4}>TOTAIS / MÉDIA</td>
                <td className="px-3 py-2 text-sm text-right text-gray-800">{condTotais.qtd}</td>
                <td className="px-3 py-2" />
                <td className="px-3 py-2 text-sm text-right text-orange-600">{fmt(condTotais.custo)}</td>
                <td className="px-3 py-2 text-sm text-right text-blue-700">{fmt(condTotais.faturado)}</td>
                <td className={`px-3 py-2 text-sm text-right ${condTotais.lucro >= 0 ? 'text-green-700' : 'text-red-600'}`}>{fmt(condTotais.lucro)}</td>
                <td className="px-3 py-2 text-sm text-right text-gray-700">{condTotais.faturado > 0 ? (condTotais.lucro / condTotais.faturado * 100).toFixed(1) : '0'}%</td>
                {depositosCond.map((d) => <td key={d.id} className="px-3 py-2" />)}
                <td className="px-3 py-2 text-sm text-right text-gray-800 tabular-nums">{condTotais.estoqueTotal}</td>
                <td className="px-3 py-2 text-sm text-right text-gray-700">{fmt(condTotais.valorEstoque)}</td>
              </tr>
            )}
          </Tabela>
        </div>
      )}

      {/* ---------------- Produtos ---------------- */}
      {aba === 'produtos' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <RankingBox titulo="Mais vendidos (quantidade)" filename={`mais_vendidos_${dataInicio}_${dataFim}.csv`}
            cols={[{ key: 'nome', label: 'Produto' }, { key: 'qtd', label: 'Qtd' }, { key: 'vendido', label: 'Valor', money: true }]}
            rows={asRows(rankQtd)} head={['Produto', 'Qtd', 'Valor']}>
            {rankQtd.slice(0, 20).map((p, i) => (
              <tr key={i} className="hover:bg-blue-50/60">
                <td className="px-4 py-3 text-sm font-medium text-gray-800">{p.nome}</td>
                <td className="px-4 py-3">
                  <div className="flex items-center justify-end gap-2">
                    <div className="w-20 shrink-0"><Barra frac={p.qtd / maxQtd} /></div>
                    <span className="text-sm font-semibold text-blue-600">{p.qtd}</span>
                  </div>
                </td>
                <td className="px-4 py-3 text-sm text-right text-gray-600">{fmt(p.vendido)}</td>
              </tr>
            ))}
          </RankingBox>
          <RankingBox titulo="Top clientes (faturamento)" filename={`top_clientes_${dataInicio}_${dataFim}.csv`}
            cols={[{ key: 'nome', label: 'Cliente' }, { key: 'qtd', label: 'Compras' }, { key: 'total', label: 'Total', money: true }]}
            rows={asRows(rankClientes)} head={['Cliente', 'Compras', 'Total']}>
            {rankClientes.slice(0, 20).map((c, i) => (
              <tr key={i} className="hover:bg-blue-50/60">
                <td className="px-4 py-3 text-sm font-medium text-gray-800">{c.nome}</td>
                <td className="px-4 py-3 text-sm text-right text-gray-600">{c.qtd}</td>
                <td className="px-4 py-3">
                  <div className="flex items-center justify-end gap-2">
                    <div className="w-20 shrink-0"><Barra frac={c.total / maxCli} cor="#F47920" /></div>
                    <span className="text-sm font-semibold text-gray-800">{fmt(c.total)}</span>
                  </div>
                </td>
              </tr>
            ))}
          </RankingBox>
        </div>
      )}

      {/* ---------------- Curva ABC ---------------- */}
      {aba === 'abc' && (
        <div className="space-y-6">
          <p className="text-[11px] text-gray-400">Classe A = os que somam até 80% do faturamento · B = até 95% · C = o resto. É onde focar.</p>
          {abcProdutos.length > 0 && <ParetoChart dados={abcProdutos} />}
          <div className="grid gap-6 lg:grid-cols-2">
            <div>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="font-semibold text-gray-800">ABC de Produtos <span className="text-xs font-normal text-gray-400">(A:{contaClasse(abcProdutos, 'A')} B:{contaClasse(abcProdutos, 'B')} C:{contaClasse(abcProdutos, 'C')})</span></h3>
                <ExportCsv filename={`abc_produtos_${dataInicio}_${dataFim}.csv`}
                  cols={[{ key: 'classe', label: 'Classe' }, { key: 'nome', label: 'Produto' }, { key: 'qtd', label: 'Qtd' }, { key: 'valor', label: 'Faturamento', money: true }, { key: 'pctAcum', label: '% Acum' }]}
                  rows={asRows(abcProdutos)} />
              </div>
              <Tabela vazio={abcProdutos.length === 0} vazioMsg="Sem vendas no período." head={['', 'Produto', 'Faturamento', '% Acum']} alinhas={['c', 'l', 'r', 'r']}>
                {abcProdutos.map((p, i) => (
                  <tr key={i} className="hover:bg-blue-50/60">
                    <td className="px-4 py-3 text-center"><span className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${badgeABC(p.classe)}`}>{p.classe}</span></td>
                    <td className="px-4 py-3 text-sm font-medium text-gray-800">{p.nome}</td>
                    <td className="px-4 py-3 text-sm text-right text-gray-700">{fmt(p.valor)}</td>
                    <td className="px-4 py-3 text-sm text-right text-gray-500">{p.pctAcum.toFixed(1)}%</td>
                  </tr>
                ))}
              </Tabela>
            </div>
            <div>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="font-semibold text-gray-800">ABC de Clientes <span className="text-xs font-normal text-gray-400">(A:{contaClasse(abcClientes, 'A')} B:{contaClasse(abcClientes, 'B')} C:{contaClasse(abcClientes, 'C')})</span></h3>
                <ExportCsv filename={`abc_clientes_${dataInicio}_${dataFim}.csv`}
                  cols={[{ key: 'classe', label: 'Classe' }, { key: 'nome', label: 'Cliente' }, { key: 'qtd', label: 'Compras' }, { key: 'valor', label: 'Faturamento', money: true }, { key: 'pctAcum', label: '% Acum' }]}
                  rows={asRows(abcClientes)} />
              </div>
              <Tabela vazio={abcClientes.length === 0} vazioMsg="Sem vendas no período." head={['', 'Cliente', 'Faturamento', '% Acum']} alinhas={['c', 'l', 'r', 'r']}>
                {abcClientes.map((c, i) => (
                  <tr key={i} className="hover:bg-blue-50/60">
                    <td className="px-4 py-3 text-center"><span className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${badgeABC(c.classe)}`}>{c.classe}</span></td>
                    <td className="px-4 py-3 text-sm font-medium text-gray-800">{c.nome}</td>
                    <td className="px-4 py-3 text-sm text-right text-gray-700">{fmt(c.valor)}</td>
                    <td className="px-4 py-3 text-sm text-right text-gray-500">{c.pctAcum.toFixed(1)}%</td>
                  </tr>
                ))}
              </Tabela>
            </div>
          </div>
        </div>
      )}

      {/* ---------------- Estoque ---------------- */}
      {aba === 'estoque' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Card label="Investido (a custo)" valor={fmt(valorCusto)} cor="text-orange-600" />
            <Card label="Potencial (a venda)" valor={fmt(valorVenda)} cor="text-green-600" />
            <Card label="Críticos" valor={String(criticos.length)} cor={criticos.length > 0 ? 'text-red-600' : 'text-gray-800'} />
            <Card label="Repor (giro)" valor={String(previsao.length)} cor="text-blue-600" />
          </div>

          {criticos.length > 0 && (
            <div>
              <h3 className="mb-2 font-semibold text-gray-800">⚠️ Estoque crítico (no/abaixo do mínimo)</h3>
              <Tabela vazio={false} head={['Produto', 'Em estoque', 'Mínimo']} alinhas={['l', 'r', 'r']}>
                {criticos.map((c, i) => (
                  <tr key={i} className="hover:bg-blue-50/60">
                    <td className="px-4 py-3 text-sm font-medium text-gray-800">{c.nome}</td>
                    <td className="px-4 py-3 text-sm text-right font-semibold text-red-600">{c.qtd}</td>
                    <td className="px-4 py-3 text-sm text-right text-gray-500">{c.minimo}</td>
                  </tr>
                ))}
              </Tabela>
            </div>
          )}

          {previsao.length > 0 && (
            <div>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="font-semibold text-gray-800">🔄 Previsão de compra (giro dos últimos 30 dias)</h3>
                <ExportCsv filename={`previsao_compra_${dataFim}.csv`}
                  cols={[{ key: 'nome', label: 'Produto' }, { key: 'estoque', label: 'Estoque' }, { key: 'vendido30', label: 'Vendido 30d' }, { key: 'sugestao', label: 'Sugestão compra' }]}
                  rows={asRows(previsao)} />
              </div>
              <Tabela vazio={false} head={['Produto', 'Estoque', 'Vendido 30d', 'Sugestão']} alinhas={['l', 'r', 'r', 'r']}>
                {previsao.map((p, i) => (
                  <tr key={i} className="hover:bg-blue-50/60">
                    <td className="px-4 py-3 text-sm font-medium text-gray-800">{p.nome}</td>
                    <td className="px-4 py-3 text-sm text-right text-gray-600">{p.estoque}</td>
                    <td className="px-4 py-3 text-sm text-right text-gray-600">{p.vendido30}</td>
                    <td className="px-4 py-3 text-sm text-right font-semibold text-blue-600">+{p.sugestao}</td>
                  </tr>
                ))}
              </Tabela>
            </div>
          )}

          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="font-semibold text-gray-800">Estoque atual</h3>
              <ExportCsvLazy aba="estoque" filename={`estoque_${dataFim}.csv`}
                cols={[{ key: 'nome', label: 'Produto' }, { key: 'deposito', label: 'Depósito' }, { key: 'quantidade', label: 'Qtd' }, { key: 'custo', label: 'Custo Unit', money: true }, { key: 'preco', label: 'Venda Unit', money: true }]} />
            </div>
            {estoque.length > AMOSTRA && <p className="mb-2 text-[11px] text-gray-400">Mostrando {AMOSTRA} de {estoque.length} — exporte o CSV pra lista completa.</p>}
            <Tabela vazio={estoque.length === 0} vazioMsg="Sem dados de estoque."
              head={['Produto', 'Depósito', 'Qtd', 'Total Custo', 'Total Venda']} alinhas={['l', 'l', 'r', 'r', 'r']}>
              {estoque.slice(0, AMOSTRA).map((e, i) => (
                <tr key={i} className="hover:bg-blue-50/60">
                  <td className="px-4 py-3 text-sm font-medium text-gray-800">{e.nome}</td>
                  <td className="px-4 py-3 text-sm text-gray-500">{e.deposito}</td>
                  <td className="px-4 py-3 text-sm text-right text-gray-700">{e.quantidade}</td>
                  <td className="px-4 py-3 text-sm text-right text-orange-600">{fmt(e.quantidade * e.custo)}</td>
                  <td className="px-4 py-3 text-sm text-right font-semibold text-gray-800">{fmt(e.quantidade * e.preco)}</td>
                </tr>
              ))}
            </Tabela>
          </div>
        </div>
      )}

      {/* ---------------- Imobilizado ---------------- */}
      {aba === 'imobilizado' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Card label="Investido (a custo)" valor={fmt(imobTotalCusto)} cor="text-orange-600" />
            <Card label="Potencial (a venda)" valor={fmt(imobTotalVenda)} cor="text-green-600" />
            <Card label="Categorias" valor={String(imobPorCat.length)} cor="text-gray-800" />
            <Card label="Depósitos" valor={String(imobDepSel ? imobDepSel.length : depsList.length)} cor="text-blue-600" />
          </div>

          <div>
            <h3 className="mb-2 font-semibold text-gray-800">Depósitos</h3>
            <div className="flex flex-wrap gap-1.5">
              <Link prefetch={false} href="/painel/relatorios?aba=imobilizado&deps=todas"
                className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${!imobDepSel ? 'bg-blue-600 text-white' : 'bg-gray-50 text-gray-500 hover:bg-gray-100'}`}>
                Todas
              </Link>
              {depsList.map((d) => {
                const sel = imobDepSel ? imobDepSel.includes(d.id) : false
                let nova: string[] | null
                if (!imobDepSel) nova = [d.id]
                else if (sel) { nova = imobDepSel.filter((x) => x !== d.id); if (nova.length === 0) nova = null }
                else nova = [...imobDepSel, d.id]
                const novoDeps = !nova || nova.length === 0 ? 'todas' : nova.join(',')
                return (
                  <Link key={d.id} prefetch={false} href={`/painel/relatorios?aba=imobilizado&deps=${novoDeps}`}
                    className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${sel ? 'bg-blue-600 text-white' : 'bg-gray-50 text-gray-500 hover:bg-gray-100'}`}>
                    {d.nome}
                  </Link>
                )
              })}
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="font-semibold text-gray-800">Por categoria</h3>
              <ExportCsv filename={`imobilizado_${dataFim}.csv`}
                cols={[{ key: 'categoria', label: 'Categoria' }, { key: 'custo', label: 'Custo', money: true }, { key: 'venda', label: 'Venda', money: true }, { key: 'qtd', label: 'Qtd' }, { key: 'n', label: 'Produtos' }]}
                rows={asRows(imobPorCat)} />
            </div>
            <Tabela vazio={imobPorCat.length === 0} vazioMsg="Sem itens em estoque."
              head={['Categoria', 'Custo', 'Venda', 'Qtd', 'Produtos']} alinhas={['l', 'r', 'r', 'r', 'r']}>
              {imobPorCat.map((c) => (
                <tr key={c.categoria} className="hover:bg-blue-50/60">
                  <td className="px-4 py-3 text-sm font-medium text-gray-800">{c.categoria}</td>
                  <td className="px-4 py-3 text-sm text-right text-orange-600">{fmt(c.custo)}</td>
                  <td className="px-4 py-3 text-sm text-right font-semibold text-gray-800">{fmt(c.venda)}</td>
                  <td className="px-4 py-3 text-sm text-right text-gray-600">{c.qtd}</td>
                  <td className="px-4 py-3 text-sm text-right text-gray-500">{c.n}</td>
                </tr>
              ))}
              {imobPorCat.length > 0 && (
                <tr className="border-t border-gray-200 bg-gray-50">
                  <td className="px-4 py-3 text-sm font-bold text-gray-800">TOTAL</td>
                  <td className="px-4 py-3 text-sm text-right font-bold text-orange-600">{fmt(imobTotalCusto)}</td>
                  <td className="px-4 py-3 text-sm text-right font-bold text-gray-800">{fmt(imobTotalVenda)}</td>
                  <td className="px-4 py-3 text-sm text-right text-gray-600">{imobPorCat.reduce((s, c) => s + c.qtd, 0)}</td>
                  <td className="px-4 py-3 text-sm text-right text-gray-600">{imobPorCat.reduce((s, c) => s + c.n, 0)}</td>
                </tr>
              )}
            </Tabela>
          </div>
        </div>
      )}

      {/* ---------------- Formas de pagamento ---------------- */}
      {aba === 'formas' && (
        <div className="space-y-4">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-center">
            <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
              {totalFormas > 0 ? (
                <Donut centro={totalFormas >= 1000 ? `R$ ${(totalFormas / 1000).toFixed(1)}k` : fmt(totalFormas)} centroLabel="em vendas"
                  slices={rankFormas.slice(0, 6).map((f, i) => ({ label: f.nome, valor: f.total, cor: ['#1B6CA8', '#F47920', '#22c55e', '#eab308', '#a855f7', '#94a3b8'][i] }))} />
              ) : <p className="text-sm text-gray-400">Sem pagamentos no período.</p>}
            </div>
            <div className="flex-1">
              <div className="mb-2 flex justify-end">
                <ExportCsv filename={`formas_pagamento_${dataInicio}_${dataFim}.csv`}
                  cols={[{ key: 'nome', label: 'Forma' }, { key: 'qtd', label: 'Qtd' }, { key: 'total', label: 'Total', money: true }]} rows={asRows(rankFormas)} />
              </div>
              <Tabela vazio={rankFormas.length === 0} vazioMsg="Sem pagamentos no período." head={['Forma', 'Qtd', 'Total', '%']} alinhas={['l', 'r', 'r', 'r']}>
                {rankFormas.map((f, i) => (
                  <tr key={i} className="hover:bg-blue-50/60">
                    <td className="px-4 py-3 text-sm font-medium text-gray-800">{f.nome}</td>
                    <td className="px-4 py-3 text-sm text-right text-gray-600">{f.qtd}</td>
                    <td className="px-4 py-3 text-sm text-right font-semibold text-gray-800">{fmt(f.total)}</td>
                    <td className="px-4 py-3 text-sm text-right text-gray-500">{totalFormas > 0 ? ((f.total / totalFormas) * 100).toFixed(0) : 0}%</td>
                  </tr>
                ))}
              </Tabela>
            </div>
          </div>
        </div>
      )}

      {/* ---------------- Por loja ---------------- */}
      {aba === 'porloja' && (
        <RankSimples titulo="Vendas por loja" filename={`vendas_por_loja_${dataInicio}_${dataFim}.csv`}
          rows={rankLojas} colLabel="Loja" />
      )}

      {/* ---------------- Por vendedor ---------------- */}
      {aba === 'porvendedor' && (
        <RankSimples titulo="Vendas por vendedor" filename={`vendas_por_vendedor_${dataInicio}_${dataFim}.csv`}
          rows={rankVendedores} colLabel="Vendedor" />
      )}

      {/* ---------------- Periodicidade ---------------- */}
      {aba === 'periodicidade' && (
        <div className="space-y-4">
          <p className="text-[11px] text-gray-400">Em que dia da semana a loja mais vende — útil pra escala e promoções.</p>
          <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm space-y-2">
            {periodicidade.map((p) => (
              <div key={p.dia} className="flex items-center gap-3">
                <span className="w-20 shrink-0 text-sm text-gray-600">{p.dia}</span>
                <div className="flex-1"><Barra frac={p.total / maxPeriodo} /></div>
                <span className="w-28 shrink-0 text-right text-sm font-semibold text-gray-800">{fmt(p.total)}</span>
                <span className="w-16 shrink-0 text-right text-xs text-gray-400">{p.qtd} vd</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ---------------- Clientes inativos ---------------- */}
      {aba === 'inativos' && (
        <div className="space-y-4">
          <p className="text-[11px] text-gray-400">Clientes cuja <b>última compra caiu no período selecionado</b> (e não voltaram desde então) — candidatos a reativar. Filtra por loja e período. Escolha um período passado pra achar quem sumiu.</p>
          <div className="flex justify-end">
            <ExportCsv filename={`clientes_inativos_${dataFim}.csv`}
              cols={[{ key: 'nome', label: 'Cliente' }, { key: 'dias', label: 'Dias sem comprar' }, { key: 'ultima', label: 'Última compra' }]} rows={asRows(inativos)} />
          </div>
          <Tabela vazio={inativos.length === 0} vazioMsg="Nenhum cliente inativo. 👏" head={['Cliente', 'Última compra', 'Dias sem comprar']} alinhas={['l', 'l', 'r']}>
            {inativos.map((c, i) => (
              <tr key={i} className="hover:bg-blue-50/60">
                <td className="px-4 py-3 text-sm font-medium text-gray-800">{c.nome}</td>
                <td className="px-4 py-3 text-sm text-gray-500">{formatDate(c.ultima)}</td>
                <td className={`px-4 py-3 text-sm text-right font-medium ${c.dias > 120 ? 'text-red-600' : 'text-orange-500'}`}>{c.dias}</td>
              </tr>
            ))}
          </Tabela>
        </div>
      )}

      {/* ---------------- Aniversariantes ---------------- */}
      {aba === 'aniversarios' && (
        <div className="space-y-4">
          <p className="text-[11px] text-gray-400">Aniversariantes deste mês — manda um desconto no WhatsApp e vende mais.</p>
          <div className="flex justify-end">
            <ExportCsv filename={`aniversariantes.csv`}
              cols={[{ key: 'dia', label: 'Dia' }, { key: 'nome', label: 'Cliente' }, { key: 'telefone', label: 'Telefone' }]} rows={asRows(aniversariantes)} />
          </div>
          <Tabela vazio={aniversariantes.length === 0} vazioMsg="Ninguém faz aniversário este mês (ou faltam datas nos cadastros)." head={['Dia', 'Cliente', 'Telefone']} alinhas={['c', 'l', 'l']}>
            {aniversariantes.map((a, i) => (
              <tr key={i} className="hover:bg-blue-50/60">
                <td className="px-4 py-3 text-center"><span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-pink-100 text-xs font-bold text-pink-700">{a.dia}</span></td>
                <td className="px-4 py-3 text-sm font-medium text-gray-800">🎂 {a.nome}</td>
                <td className="px-4 py-3 text-sm text-gray-500">{a.telefone || '—'}</td>
              </tr>
            ))}
          </Tabela>
        </div>
      )}

      {/* ---------------- Comissões ---------------- */}
      {aba === 'comissoes' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Card label="Comissão no período" valor={fmt(totalComissao)} cor="text-green-600" />
            <Card label="% aplicado" valor={`${comissaoPctG}%`} cor="text-gray-800" />
            <Card label="Pessoas no time" valor={String(totalTime)} cor="text-gray-800" />
            <Card label="Lojas" valor={String(comissoesLoja.length)} cor="text-gray-800" />
          </div>
          {comissaoPctG === 0 && <p className="text-[11px] text-orange-500">Defina a % de comissão em Configurações pra calcular.</p>}
          <p className="text-[11px] text-gray-400">
            A venda é da loja, não do vendedor: a comissão é da loja e o valor dividido é o mesmo para cada pessoa do time.
            Para ver quanto cada pessoa atendeu, use o relatório de vendas por vendedor.
          </p>
          <div className="flex justify-end">
            <ExportCsv filename={`comissoes_${dataInicio}_${dataFim}.csv`}
              cols={[{ key: 'loja', label: 'Loja' }, { key: 'bruto', label: 'Venda bruta', money: true }, { key: 'devolvido', label: 'Devoluções', money: true }, { key: 'comissao', label: 'Comissão', money: true }, { key: 'time', label: 'Pessoas' }, { key: 'porPessoa', label: 'Por pessoa', money: true }]} rows={asRows(comissoesLoja)} />
          </div>
          <Tabela vazio={comissoesLoja.length === 0} vazioMsg="Sem vendas no período." head={['Loja', 'Venda bruta', 'Devoluções', 'Comissão', 'Pessoas', 'Por pessoa']} alinhas={['l', 'r', 'r', 'r', 'r', 'r']}>
            {comissoesLoja.map((c, i) => (
              <tr key={i} className="hover:bg-blue-50/60">
                <td className="px-4 py-3 text-sm font-medium text-gray-800">{c.loja}</td>
                <td className="px-4 py-3 text-sm text-right text-gray-700">{fmt(c.bruto)}</td>
                <td className="px-4 py-3 text-sm text-right text-red-600">−{fmt(c.devolvido)}</td>
                <td className="px-4 py-3 text-sm text-right font-semibold text-green-600">{fmt(c.comissao)}</td>
                <td className="px-4 py-3 text-sm text-right text-gray-700">{c.time}</td>
                <td className="px-4 py-3 text-sm text-right font-semibold text-gray-800">{fmt(c.porPessoa)}</td>
              </tr>
            ))}
          </Tabela>
        </div>
      )}

      {/* ---------------- Previsão de Caixa ---------------- */}
      {aba === 'previsaocaixa' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <Card label="A receber (futuro)" valor={fmt(prevReceber)} cor="text-green-600" />
            <Card label="A pagar (futuro)" valor={fmt(prevPagar)} cor="text-red-500" />
            <Card label="Saldo projetado" valor={fmt(prevReceber - prevPagar)} cor={prevReceber - prevPagar >= 0 ? 'text-blue-600' : 'text-red-500'} />
          </div>
          <p className="text-[11px] text-gray-400">Lançamentos pendentes com vencimento a partir de hoje. Independe do filtro de período.</p>
          <Tabela vazio={prevCaixa.length === 0} vazioMsg="Nada pendente pra frente." head={['Vencimento', 'Descrição', 'Valor', 'Saldo projetado']} alinhas={['l', 'l', 'r', 'r']}>
            {prevCaixa.map((l, i) => (
              <tr key={i} className="hover:bg-blue-50/60">
                <td className="px-4 py-3 text-sm text-gray-600">{formatDate(l.data)}</td>
                <td className="px-4 py-3 text-sm text-gray-700">{l.descricao}</td>
                <td className={`px-4 py-3 text-sm text-right font-medium ${l.valor >= 0 ? 'text-green-600' : 'text-red-500'}`}>{fmt(l.valor)}</td>
                <td className={`px-4 py-3 text-sm text-right font-semibold ${l.saldo >= 0 ? 'text-blue-600' : 'text-red-500'}`}>{fmt(l.saldo)}</td>
              </tr>
            ))}
          </Tabela>
        </div>
      )}

      {/* ---------------- Comparativo ---------------- */}
      {aba === 'comparativo' && (
        <div className="space-y-4">
          <p className="text-[11px] text-gray-400">Período selecionado × período anterior de mesmo tamanho.</p>
          <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white shadow-sm">
            <table className="min-w-full divide-y divide-gray-100">
              <thead className="bg-gray-50"><tr>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Indicador</th>
                <th className="px-4 py-3 text-right text-xs font-semibold text-gray-500 uppercase">Anterior</th>
                <th className="px-4 py-3 text-right text-xs font-semibold text-gray-500 uppercase">Atual</th>
                <th className="px-4 py-3 text-right text-xs font-semibold text-gray-500 uppercase">Variação</th>
              </tr></thead>
              <tbody className="divide-y divide-gray-50">
                {[
                  { l: 'Receita', a: compAtual.receita, b: compAnt.receita, money: true, inv: false },
                  { l: 'Despesas', a: compAtual.despesas, b: compAnt.despesas, money: true, inv: true },
                  { l: 'Resultado', a: compAtual.receita - compAtual.despesas, b: compAnt.receita - compAnt.despesas, money: true, inv: false },
                  { l: 'Nº de vendas', a: compAtual.nvendas, b: compAnt.nvendas, money: false, inv: false },
                ].map((r, i) => {
                  const v = variacao(r.a, r.b)
                  // pra despesas, subir é ruim (vermelho); pro resto, subir é bom (verde)
                  const bom = r.inv ? v <= 0 : v >= 0
                  return (
                    <tr key={i} className="hover:bg-blue-50/60">
                      <td className="px-4 py-3 text-sm font-medium text-gray-800">{r.l}</td>
                      <td className="px-4 py-3 text-sm text-right text-gray-500">{r.money ? fmt(r.b) : r.b}</td>
                      <td className="px-4 py-3 text-sm text-right font-semibold text-gray-800">{r.money ? fmt(r.a) : r.a}</td>
                      <td className={`px-4 py-3 text-sm text-right font-semibold ${bom ? 'text-green-600' : 'text-red-500'}`}>{v >= 0 ? '▲' : '▼'} {Math.abs(v).toFixed(0)}%</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ---------------- Itens por vendedor ---------------- */}
      {aba === 'itensvendedor' && (
        <div className="space-y-6">
          {itensVendedor.length === 0 && <p className="text-sm text-gray-400">Sem vendas no período.</p>}
          {itensVendedor.map((v) => (
            <div key={v.vendedor}>
              <h3 className="mb-2 font-semibold text-gray-800">{v.vendedor}</h3>
              <Tabela vazio={false} head={['Produto', 'Qtd', 'Valor']} alinhas={['l', 'r', 'r']}>
                {v.itens.map((it, i) => (
                  <tr key={i} className="hover:bg-blue-50/60">
                    <td className="px-4 py-3 text-sm font-medium text-gray-800">{it.nome}</td>
                    <td className="px-4 py-3 text-sm text-right font-semibold text-blue-600">{it.qtd}</td>
                    <td className="px-4 py-3 text-sm text-right text-gray-600">{fmt(it.valor)}</td>
                  </tr>
                ))}
              </Tabela>
            </div>
          ))}
        </div>
      )}

      {/* ---------------- Precificação ---------------- */}
      {aba === 'precificacao' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <ExportCsvLazy aba="precificacao" filename={`precificacao.csv`}
              cols={[{ key: 'nome', label: 'Produto' }, { key: 'custo', label: 'Custo', money: true }, { key: 'preco', label: 'Preço', money: true }, { key: 'minimo', label: 'Mínimo', money: true }, { key: 'margem', label: 'Margem %' }]} />
          </div>
          {totalPrecos > AMOSTRA && <p className="text-[11px] text-gray-400">Mostrando {AMOSTRA} de {totalPrecos} — exporte o CSV pra lista completa.</p>}
          <Tabela vazio={totalPrecos === 0} vazioMsg="Sem produtos." head={['Produto', 'Custo', 'Preço', 'Mínimo', 'Margem']} alinhas={['l', 'r', 'r', 'r', 'r']}>
            {precos.slice(0, AMOSTRA).map((p, i) => (
              <tr key={i} className="hover:bg-blue-50/60">
                <td className="px-4 py-3 text-sm font-medium text-gray-800">{p.nome}</td>
                <td className="px-4 py-3 text-sm text-right text-orange-500">{fmt(p.custo)}</td>
                <td className="px-4 py-3 text-sm text-right font-semibold text-gray-800">{fmt(p.preco)}</td>
                <td className="px-4 py-3 text-sm text-right text-gray-400">{p.minimo > 0 ? fmt(p.minimo) : '—'}</td>
                <td className={`px-4 py-3 text-sm text-right ${p.margem < 0 ? 'text-red-500' : 'text-gray-600'}`}>{p.margem.toFixed(0)}%</td>
              </tr>
            ))}
          </Tabela>
        </div>
      )}

      {/* ---------------- Pedidos ---------------- */}
      {aba === 'pedidos' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {Object.entries(pedidosResumo).map(([st, n]) => (
              <span key={st} className="rounded-lg bg-gray-100 px-3 py-1.5 text-sm text-gray-600">{st}: <b className="text-gray-900">{n}</b></span>
            ))}
          </div>
          <div className="flex justify-end">
            <ExportCsv filename={`pedidos_${dataInicio}_${dataFim}.csv`}
              cols={[{ key: 'numero', label: 'Nº' }, { key: 'tipo', label: 'Tipo' }, { key: 'cliente', label: 'Cliente' }, { key: 'status', label: 'Status' }, { key: 'total', label: 'Total', money: true }]} rows={asRows(pedidosLista)} />
          </div>
          <Tabela vazio={pedidosLista.length === 0} vazioMsg="Nenhum pedido no período." head={['Nº', 'Tipo', 'Cliente', 'Status', 'Total']} alinhas={['l', 'l', 'l', 'c', 'r']}>
            {pedidosLista.map((p, i) => (
              <tr key={i} className="hover:bg-blue-50/60">
                <td className="px-4 py-3 text-sm font-medium text-gray-800">{p.numero ? `#${p.numero}` : '—'}</td>
                <td className="px-4 py-3 text-sm text-gray-500">{p.tipo}</td>
                <td className="px-4 py-3 text-sm text-gray-700">{p.cliente}</td>
                <td className="px-4 py-3 text-center"><span className="inline-flex rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600">{p.status}</span></td>
                <td className="px-4 py-3 text-sm text-right font-semibold text-gray-800">{fmt(p.total)}</td>
              </tr>
            ))}
          </Tabela>
        </div>
      )}

      {/* ---------------- Entrada de Produtos ---------------- */}
      {aba === 'entradas' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <Card label="Total entrado (custo)" valor={fmt(totalEntradas)} cor="text-orange-600" />
            <Card label="Produtos distintos" valor={String(entradas.length)} cor="text-gray-800" />
          </div>
          <div className="flex justify-end">
            <ExportCsv filename={`entradas_${dataInicio}_${dataFim}.csv`}
              cols={[{ key: 'nome', label: 'Produto' }, { key: 'qtd', label: 'Qtd' }, { key: 'valor', label: 'Custo total', money: true }]} rows={asRows(entradas)} />
          </div>
          <Tabela vazio={entradas.length === 0} vazioMsg="Nenhuma nota de entrada recebida no período." head={['Produto', 'Qtd', 'Custo total']} alinhas={['l', 'r', 'r']}>
            {entradas.map((e, i) => (
              <tr key={i} className="hover:bg-blue-50/60">
                <td className="px-4 py-3 text-sm font-medium text-gray-800">{e.nome}</td>
                <td className="px-4 py-3 text-sm text-right font-semibold text-blue-600">{e.qtd}</td>
                <td className="px-4 py-3 text-sm text-right text-gray-700">{fmt(e.valor)}</td>
              </tr>
            ))}
          </Tabela>
        </div>
      )}

      {/* ---------------- Produtos por Fornecedor ---------------- */}
      {aba === 'porfornecedor' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <ExportCsv filename={`produtos_por_fornecedor.csv`}
              cols={[{ key: 'fornecedor', label: 'Fornecedor' }, { key: 'produtos', label: 'Produtos' }]} rows={asRows(porFornecedor)} />
          </div>
          <Tabela vazio={porFornecedor.length === 0} vazioMsg="Sem produtos." head={['Fornecedor', 'Nº de produtos']} alinhas={['l', 'r']}>
            {porFornecedor.map((f, i) => (
              <tr key={i} className="hover:bg-blue-50/60">
                <td className="px-4 py-3 text-sm font-medium text-gray-800">{f.fornecedor}</td>
                <td className="px-4 py-3 text-sm text-right font-semibold text-gray-800">{f.produtos}</td>
              </tr>
            ))}
          </Tabela>
        </div>
      )}

      {/* ---------------- Inventário (folha de contagem) ---------------- */}
      {aba === 'inventario' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-[11px] text-gray-400">Folha pra contagem física. Exporte, conte, compare com o sistema.</p>
            <ExportCsvLazy aba="inventario" filename={`inventario_${dataFim}.csv`}
              cols={[{ key: 'nome', label: 'Produto' }, { key: 'deposito', label: 'Depósito' }, { key: 'sistema', label: 'Sistema' }, { key: 'contagem', label: 'Contagem' }, { key: 'custo', label: 'Custo Unit', money: true }]} />
          </div>
          {totalInventario > AMOSTRA && <p className="text-[11px] text-gray-400">Mostrando {AMOSTRA} de {totalInventario} — exporte o CSV pra folha completa.</p>}
          <Tabela vazio={totalInventario === 0} vazioMsg="Sem estoque." head={['Produto', 'Depósito', 'Sistema', 'Contagem']} alinhas={['l', 'l', 'r', 'r']}>
            {inventario.slice(0, AMOSTRA).map((e, i) => (
              <tr key={i} className="hover:bg-blue-50/60">
                <td className="px-4 py-3 text-sm font-medium text-gray-800">{e.nome}</td>
                <td className="px-4 py-3 text-sm text-gray-500">{e.deposito}</td>
                <td className="px-4 py-3 text-sm text-right text-gray-700">{e.sistema}</td>
                <td className="px-4 py-3 text-right text-gray-300">____</td>
              </tr>
            ))}
          </Tabela>
        </div>
      )}

      {/* ---------------- Movimentações x Saldo ---------------- */}
      {aba === 'movsaldo' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <ExportCsv filename={`movimentacoes_${dataInicio}_${dataFim}.csv`}
              cols={[{ key: 'nome', label: 'Produto' }, { key: 'entradas', label: 'Entradas' }, { key: 'saidas', label: 'Saídas' }, { key: 'saldo', label: 'Saldo atual' }]} rows={asRows(movSaldo)} />
          </div>
          <Tabela vazio={movSaldo.length === 0} vazioMsg="Sem movimentações no período." head={['Produto', 'Entradas', 'Saídas', 'Saldo atual']} alinhas={['l', 'r', 'r', 'r']}>
            {movSaldo.map((m, i) => (
              <tr key={i} className="hover:bg-blue-50/60">
                <td className="px-4 py-3 text-sm font-medium text-gray-800">{m.nome}</td>
                <td className="px-4 py-3 text-sm text-right text-green-600">+{m.entradas}</td>
                <td className="px-4 py-3 text-sm text-right text-red-500">−{m.saidas}</td>
                <td className="px-4 py-3 text-sm text-right font-semibold text-gray-800">{m.saldo}</td>
              </tr>
            ))}
          </Tabela>
        </div>
      )}

      {/* ---------------- Remanejo ---------------- */}
      {aba === 'remanejo' && (
        <div className="space-y-4">
          <p className="text-[11px] text-gray-400">Peças que estão no depósito (ESTOQUE) e ainda não foram mandadas pra LOJA — é o que precisa ser remanejado pro balcão. Agrupado por loja.</p>
          <div className="flex justify-end">
            <ExportCsv filename={"remanejo.csv"}
              cols={[{ key: 'loja', label: 'Loja' }, { key: 'nome', label: 'Produto' }, { key: 'codigo', label: 'Código' }, { key: 'quantidade', label: 'Qtd no estoque' }]} rows={asRows(remanejo)} />
          </div>
          <Tabela vazio={remanejo.length === 0} vazioMsg="Tudo ok — não há peça no estoque sem a loja." head={['Loja', 'Produto', 'Código', 'Qtd no estoque']} alinhas={['l', 'l', 'c', 'r']}>
            {remanejo.map((r, i) => (
              <tr key={i} className="hover:bg-blue-50/60">
                <td className="px-4 py-3 text-sm font-medium text-gray-800">{r.loja}</td>
                <td className="px-4 py-3 text-sm text-gray-700">{r.nome}</td>
                <td className="px-4 py-3 text-center text-xs font-mono text-gray-500">{r.codigo || '—'}</td>
                <td className="px-4 py-3 text-sm text-right font-semibold text-blue-600">{r.quantidade}</td>
              </tr>
            ))}
          </Tabela>
        </div>
      )}

      {/* ---------------- Performance Técnicos ---------------- */}
      {aba === 'tecnicos' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <Card label="OS no período" valor={String(osResumo.total)} cor="text-gray-900" />
            <Card label="Concluídas" valor={String(osResumo.concluidas)} cor="text-green-600" />
            <Card label="Ticket médio" valor={fmt(osResumo.total > 0 ? osResumo.faturado / osResumo.total : 0)} cor="text-gray-600" />
            <Card label="Faturado" valor={fmt(osResumo.faturado)} cor="text-blue-600" />
            <Card label="Custo (peças)" valor={fmt(osResumo.custo)} cor="text-orange-500" />
            <Card label="Lucro" valor={fmt(osResumo.lucro)} cor={osResumo.lucro >= 0 ? 'text-green-600' : 'text-red-500'} />
          </div>
          {osPorStatus.length > 0 && (
            <Tabela vazio={false} head={['Status', 'OS', 'Faturado']} alinhas={['l', 'r', 'r']}>
              {osPorStatus.map((s, i) => (
                <tr key={i} className="hover:bg-blue-50/60">
                  <td className="px-4 py-3 text-sm text-gray-700">{s.status}</td>
                  <td className="px-4 py-3 text-sm text-right text-gray-700">{s.n}</td>
                  <td className="px-4 py-3 text-sm text-right text-gray-700">{fmt(s.total)}</td>
                </tr>
              ))}
            </Tabela>
          )}
          <div className="flex justify-end">
            <ExportCsv filename={`performance_tecnicos_${dataInicio}_${dataFim}.csv`}
              cols={[{ key: 'nome', label: 'Técnico' }, { key: 'os', label: 'OS' }, { key: 'concluidas', label: 'Concluídas' }, { key: 'total', label: 'Faturado', money: true }, { key: 'custo', label: 'Custo', money: true }, { key: 'lucro', label: 'Lucro', money: true }]} rows={asRows(tecnicos)} />
          </div>
          <Tabela vazio={tecnicos.length === 0} vazioMsg="Nenhuma OS no período." head={['Técnico', 'OS', 'Concluídas', 'Faturado', 'Custo', 'Lucro']} alinhas={['l', 'r', 'r', 'r', 'r', 'r']}>
            {tecnicos.map((t, i) => (
              <tr key={i} className="hover:bg-blue-50/60">
                <td className="px-4 py-3 text-sm font-medium text-gray-800">{t.nome}</td>
                <td className="px-4 py-3 text-sm text-right text-gray-700">{t.os}</td>
                <td className="px-4 py-3 text-sm text-right text-green-600">{t.concluidas}</td>
                <td className="px-4 py-3 text-sm text-right font-semibold text-gray-800">{fmt(t.total)}</td>
                <td className="px-4 py-3 text-sm text-right text-orange-500">{fmt(t.custo)}</td>
                <td className={`px-4 py-3 text-sm text-right font-semibold ${t.lucro >= 0 ? 'text-green-600' : 'text-red-500'}`}>{fmt(t.lucro)}</td>
              </tr>
            ))}
          </Tabela>
        </div>
      )}

      {/* ---------------- Contatos ---------------- */}
      {aba === 'contatos' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <ExportCsvLazy aba="contatos" filename={`contatos.csv`}
              cols={[{ key: 'nome', label: 'Nome' }, { key: 'telefone', label: 'Telefone' }, { key: 'cidade', label: 'Cidade' }, { key: 'tipo', label: 'Tipo' }]} />
          </div>
          {contatos.length > AMOSTRA && <p className="text-[11px] text-gray-400">Mostrando {AMOSTRA} de {contatos.length} — exporte o CSV pra lista completa.</p>}
          <Tabela vazio={contatos.length === 0} vazioMsg="Sem contatos com telefone." head={['Nome', 'Telefone', 'Cidade', 'Tipo']} alinhas={['l', 'l', 'l', 'c']}>
            {contatos.slice(0, AMOSTRA).map((c, i) => (
              <tr key={i} className="hover:bg-blue-50/60">
                <td className="px-4 py-3 text-sm font-medium text-gray-800">{c.nome}</td>
                <td className="px-4 py-3 text-sm text-gray-700">{c.telefone}</td>
                <td className="px-4 py-3 text-sm text-gray-500">{c.cidade}</td>
                <td className="px-4 py-3 text-center text-xs text-gray-400">{c.tipo}</td>
              </tr>
            ))}
          </Tabela>
        </div>
      )}
    </div>
  )
}

// Ranking simples: uma dimensão × total + barra (por loja, por vendedor)
function RankSimples({ titulo, filename, rows, colLabel }: { titulo: string; filename: string; rows: { nome: string; total: number; qtd: number }[]; colLabel: string }) {
  const max = Math.max(...rows.map((r) => r.total), 1)
  const totalGeral = rows.reduce((s, r) => s + r.total, 0)
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm"><p className="text-xs text-gray-500">Total</p><p className="text-xl font-bold text-blue-600 tabular-nums">{totalGeral.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</p></div>
        <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm"><p className="text-xs text-gray-500">{colLabel}s</p><p className="text-xl font-bold text-gray-800 tabular-nums">{rows.length}</p></div>
      </div>
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-gray-800">{titulo}</h3>
        <ExportCsv filename={filename} cols={[{ key: 'nome', label: colLabel }, { key: 'qtd', label: 'Vendas' }, { key: 'total', label: 'Total', money: true }]} rows={rows as unknown as Record<string, unknown>[]} />
      </div>
      <Tabela vazio={rows.length === 0} vazioMsg="Sem vendas no período." head={[colLabel, 'Vendas', 'Total']} alinhas={['l', 'r', 'r']}>
        {rows.map((r, i) => (
          <tr key={i} className="hover:bg-blue-50/60">
            <td className="px-4 py-3 text-sm font-medium text-gray-800">{r.nome}</td>
            <td className="px-4 py-3 text-sm text-right text-gray-600">{r.qtd}</td>
            <td className="px-4 py-3">
              <div className="flex items-center justify-end gap-2">
                <div className="w-24 shrink-0"><Barra frac={r.total / max} /></div>
                <span className="text-sm font-semibold text-gray-800">{r.total.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</span>
              </div>
            </td>
          </tr>
        ))}
      </Tabela>
    </div>
  )
}

// ---- helpers de UI ----
function Tabela({ head, alinhas, children, vazio, vazioMsg }: { head: string[]; alinhas: ('l' | 'r' | 'c')[]; children: React.ReactNode; vazio: boolean; vazioMsg?: string }) {
  const al = (a: string) => a === 'r' ? 'text-right' : a === 'c' ? 'text-center' : 'text-left'
  return (
    <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white shadow-sm">
      <table className="min-w-full divide-y divide-gray-100">
        <thead className="bg-gray-50"><tr>
          {head.map((h, i) => <th key={i} className={`px-4 py-3 text-xs font-semibold text-gray-500 uppercase ${al(alinhas[i])}`}>{h}</th>)}
        </tr></thead>
        <tbody className="divide-y divide-gray-50">
          {vazio ? <tr><td colSpan={head.length} className="px-4 py-10 text-center text-sm text-gray-400">{vazioMsg}</td></tr> : children}
        </tbody>
      </table>
    </div>
  )
}

function RankingBox({ titulo, filename, cols, rows, head, children }: { titulo: string; filename: string; cols: { key: string; label: string; money?: boolean }[]; rows: Record<string, unknown>[]; head: string[]; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <h3 className="font-semibold text-gray-800">{titulo}</h3>
        <ExportCsv filename={filename} cols={cols} rows={rows} />
      </div>
      <Tabela vazio={rows.length === 0} vazioMsg="Sem vendas no período." head={head} alinhas={head.map((_, i) => (i === 0 ? 'l' : 'r'))}>
        {children}
      </Tabela>
    </div>
  )
}

function LinhaDRE({ label, valor, cor, bold, big }: { label: string; valor: number; cor: string; bold?: boolean; big?: boolean }) {
  return (
    <div className="flex items-center justify-between py-1.5">
      <span className={`${bold ? 'font-semibold' : ''} ${big ? 'text-base' : 'text-sm'} text-gray-700`}>{label}</span>
      <span className={`${bold ? 'font-bold' : 'font-medium'} ${big ? 'text-xl' : 'text-sm'} ${cor}`}>{valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</span>
    </div>
  )
}
