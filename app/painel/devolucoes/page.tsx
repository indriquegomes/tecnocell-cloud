import { createServiceClient, fetchAll, fetchAllIn } from '@/lib/supabase/server'
import { contaDaForma } from '@/lib/conta-da-forma'
import { hojeSP } from '@/lib/utils'
import { lojasDoUsuario } from '@/lib/lojas-usuario'
import { DevolucoesClient, type ItemDevolucaoLinha } from './DevolucoesClient'

export default async function DevolucoesPage({
  searchParams,
}: {
  searchParams: Promise<{ de?: string; ate?: string; q?: string; venda?: string; loja?: string; tudo?: string }>
}) {
  const { de, ate, q, venda, loja, tudo } = await searchParams
  const supabase = await createServiceClient()

  const hoje = hojeSP()
  const inicioMes = hoje.slice(0, 8) + '01'
  const dataInicio = de ?? inicioMes
  const dataFim = ate ?? hoje

  // fetchAll: antes capava em 300 e os totais (itens/valor/nº devoluções) subcontavam
  // quando o período passava disso.
  const devRaw = await fetchAll<unknown>((from, to) =>
    supabase
      .from('devolucoes')
      .select(`
        id, venda_id, pessoa_nome, vendedor_nome,
        tipo_credito, motivo, motivo_tipo, valor_total, created_at,
        itens_devolucao ( id, nome, quantidade, preco_unitario, total_item, status_produto )
      `)
      .gte('created_at', dataInicio + 'T00:00:00-03:00')
      .lte('created_at', dataFim + 'T23:59:59-03:00')
      .order('created_at', { ascending: false })
      .range(from, to))

  // Loja da devolução = loja da VENDA original (venda→caixa→loja). O depósito tem
  // loja NULL em alguns, então vem do caixa. Regra por permissão. Adendo de 29/07.
  const { todasLojas, permitidas, todas: vemTodas } = await lojasDoUsuario()
  const nomesPermitidos = permitidas.map(l => l.nome)
  const vendaIds = [...new Set((devRaw as { venda_id?: string | null }[]).map(d => d.venda_id).filter(Boolean))] as string[]
  const vendasData = vendaIds.length
    ? await fetchAllIn<{ id: string; caixa_id: string | null; numero: number | null }>(vendaIds, (chunk, from, to) => supabase.from('vendas').select('id, caixa_id, numero').in('id', chunk).range(from, to))
    : [] as { id: string; caixa_id: string | null; numero: number | null }[]
  const caixaIds = [...new Set((vendasData ?? []).map(v => v.caixa_id).filter(Boolean))] as string[]
  const caixasData = caixaIds.length
    ? await fetchAllIn<{ id: string; loja_id: string | null }>(caixaIds, (chunk, from, to) => supabase.from('caixas').select('id, loja_id').in('id', chunk).range(from, to))
    : [] as { id: string; loja_id: string | null }[]
  const nomeLoja: Record<string, string> = Object.fromEntries(todasLojas.map(l => [l.id, l.nome]))
  const lojaDoCaixa: Record<string, string | null> = Object.fromEntries((caixasData ?? []).map(c => [c.id, c.loja_id]))
  const caixaDaVenda: Record<string, string | null> = Object.fromEntries((vendasData ?? []).map(v => [v.id, v.caixa_id]))
  const numeroDaVenda: Record<string, number | null> = Object.fromEntries((vendasData ?? []).map(v => [v.id, v.numero ?? null]))
  const lojaDaVenda = (vid: string | null): string => {
    const cx = vid ? caixaDaVenda[vid] : null
    const lj = cx ? lojaDoCaixa[cx] : null
    return lj ? (nomeLoja[lj] ?? '') : ''
  }

  // Flatten: uma linha por item devolvido (padrão SIGE)
  const linhas: ItemDevolucaoLinha[] = []
  for (const dev of devRaw as never[]) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const d = dev as any
    const lojaDev = lojaDaVenda(d.venda_id ?? null)
    const itens = d.itens_devolucao ?? []
    for (const item of itens) {
      linhas.push({
        item_id:      item.id,
        devolucao_id: d.id,
        venda_id:     d.venda_id ?? null,
        venda_numero: d.venda_id ? (numeroDaVenda[d.venda_id] ?? null) : null,
        created_at:   d.created_at,
        pessoa_nome:  d.pessoa_nome ?? null,
        operador:     d.vendedor_nome ?? null,
        produto_nome: item.nome,
        quantidade:   item.quantidade,
        preco_unit:   item.preco_unitario,
        total_item:   item.total_item,
        tipo_credito:   d.tipo_credito,
        motivo:         d.motivo ?? null,
        motivo_tipo:    d.motivo_tipo ?? null,
        status_produto: item.status_produto ?? 'ok',
        loja:           lojaDev,
      })
    }
  }

  // O que aconteceu DEPOIS do crédito: quando o vale é cancelado porque a cliente quis
  // dinheiro, o app abre uma conta a pagar. Sem isto a devolução continua dizendo só
  // "Crédito conta" e ninguém vê que virou PIX a pagar — foi o que confundiu o caso da
  // LUANNA MAYARA (02/12/2026): a tela dizia crédito e o PIX ficou pendente no Financeiro.
  const idsDevolucao = [...new Set(linhas.map((l) => l.devolucao_id))]
  const estornoPorDev: Record<string, { status: string; valor: number }> = {}
  if (idsDevolucao.length) {
    const estornos = await fetchAllIn<{ devolucao_id: string | null; status: string | null; valor: number | null }>(
      idsDevolucao,
      (chunk, from, to) => supabase.from('lancamentos')
        .select('devolucao_id, status, valor')
        .eq('tipo', 'pagar')
        .ilike('descricao', 'Estorno de crédito%')
        .in('devolucao_id', chunk)
        .order('id')
        .range(from, to),
    )
    for (const e of estornos ?? []) {
      if (!e.devolucao_id) continue
      // Se houver mais de uma (estorno parcial), manda a que ainda está em aberto.
      const atual = estornoPorDev[e.devolucao_id]
      if (!atual || (atual.status === 'pago' && e.status === 'pendente')) {
        estornoPorDev[e.devolucao_id] = { status: e.status ?? '', valor: Number(e.valor ?? 0) }
      }
    }
  }

  const linhasVisiveis = linhas.filter(l =>
    (vemTodas || !l.loja || nomesPermitidos.includes(l.loja)) &&
    (!loja || l.loja === loja))

  // LISTA LIMITADA, TOTAIS INTEIROS.
  //
  // O mês inteiro dá mais de 1.800 linhas de item: mandar tudo para o navegador dava
  // 2,5 MB de página (medido em 27/10/2026). A tela agora recebe as 200 devoluções
  // mais recentes e os TOTAIS do período inteiro já calculados aqui — número não
  // muda, só a lista é curta. Quem precisa varrer o período todo clica em "ver tudo"
  // (?tudo=1), que carrega completo como antes.
  const LIMITE_DEVOLUCOES = 200
  const totalDevolucoesPeriodo = new Set(linhasVisiveis.map(l => l.devolucao_id)).size
  const totalItensPeriodo = linhasVisiveis.reduce((s, l) => s + l.quantidade, 0)
  const totalValorPeriodo = linhasVisiveis.reduce((s, l) => s + l.total_item, 0)
  const devolucoesRecentes = new Set([...new Set(linhasVisiveis.map(l => l.devolucao_id))].slice(0, LIMITE_DEVOLUCOES))
  const linhasParaTela = tudo === '1' ? linhasVisiveis : linhasVisiveis.filter(l => devolucoesRecentes.has(l.devolucao_id))

  // Contas de BANCO pro reembolso em PIX/cartão: quem devolve escolhe de qual
  // conta o dinheiro sai. Antes a devolução gravava só a palavra "pix" e o
  // saldo era descontado de um chute (a primeira conta daquele tipo) — com
  // PIX/TON/PagBank em duas lojas, dava pra tirar de Petrópolis um reembolso
  // feito em Teresópolis. Dinheiro NÃO entra aqui: continua saindo da gaveta
  // do caixa aberto, como sangria (decisão do dono em 26/08).
  const { data: contasBanco } = await supabase
    .from('contas')
    .select('id, nome, loja_id')
    .eq('tipo', 'banco')
    .eq('ativa', true)
    .order('nome')

  // Conta certa do reembolso por loja e por tipo, resolvida com a MESMA regra do
  // dinheiro (`contaDaForma`: rota forma/loja → conta da forma). Antes a tela chutava
  // pelo NOME da conta e o PIX sugeria a conta do cartão.
  const contaSugeridaPorLoja: Record<string, { pix?: string; debito?: string; credito?: string }> = {}
  for (const l of todasLojas) {
    const [pix, debito, credito] = await Promise.all([
      contaDaForma(supabase, 'pix', l.id),
      contaDaForma(supabase, 'cartao_debito', l.id),
      contaDaForma(supabase, 'cartao_credito', l.id),
    ])
    contaSugeridaPorLoja[l.nome] = {
      pix: pix ?? undefined,
      debito: debito ?? undefined,
      credito: credito ?? undefined,
    }
  }

  return (
    <DevolucoesClient
      linhas={linhasParaTela.map((l) => ({ ...l, estorno: estornoPorDev[l.devolucao_id] ?? null }))}
      lojas={nomesPermitidos}
      filtros={{ de: dataInicio, ate: dataFim, q: q ?? '', loja: loja ?? '' }}
      totais={{ devolucoes: totalDevolucoesPeriodo, itens: totalItensPeriodo, valor: totalValorPeriodo }}
      limitado={tudo !== '1'}
      vendaInicial={venda ?? null}
      contas={(contasBanco ?? []).map((c) => ({
        id: c.id as string,
        nome: c.nome as string,
        loja: (c.loja_id ? nomeLoja[c.loja_id as string] : null) ?? null,
      }))}
      contaSugeridaPorLoja={contaSugeridaPorLoja}
    />
  )
}
