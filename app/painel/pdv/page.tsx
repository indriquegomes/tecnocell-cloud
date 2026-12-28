import { headers } from 'next/headers'
import { createServiceClient, fetchAll, requirePermissao, permissoesEfetivas } from '@/lib/supabase/server'
import { lojaAtivaDoCookie } from '@/lib/lojas-usuario'
import { hojeSP, formatDate } from '@/lib/utils'
import { PDVClient } from './PDVClient'
import { NovaEncomenda } from '../encomendas/NovaEncomenda'
import { EncomendasPDV, type EncomendaPDV } from './EncomendasPDV'

// Config de PDV do usuário logado (lojas permitidas + padrão). Tolerante:
// se a migration 2026-07-28 não rodou, devolve tudo liberado.
async function configPdvUsuario(supabase: Awaited<ReturnType<typeof createServiceClient>>) {
  try {
    const h = await headers()
    const userId = h.get('x-user-id')
    if (!userId) return null
    const { data } = await supabase.from('perfis')
      .select('lojas_permitidas, tabelas_permitidas, pdv_loja_id, pdv_deposito_id')
      .eq('id', userId).maybeSingle()
    if (!data) return null
    return {
      lojasPermitidas: (data.lojas_permitidas ?? []) as string[],
      tabelasPermitidas: ((data as { tabelas_permitidas?: string[] | null }).tabelas_permitidas ?? []) as string[],
      pdvLojaId: (data.pdv_loja_id ?? null) as string | null,
      pdvDepositoId: (data.pdv_deposito_id ?? null) as string | null,
    }
  } catch { return null }
}

export type PromoInfo = {
  id: string
  nome: string
  tipo: 'valor_direto' | 'progressivo' | 'leve_x_pague_y' | 'acima_x_pague_y' | 'percentual' | 'venda_casada'
  preco_promocional: number | null
  x: number | null
  y: number | null
  valor: number | null
  faixas?: { quantidade_minima: number; preco: number }[]  // progressivo: preço da unidade · venda casada: preço do conjunto
  combo?: string[]  // venda casada: produtos que formam o conjunto
  tabelas?: string[]  // tabelas_preco em que vale; vazio/ausente = todas
}

export default async function PDVPage({ searchParams }: { searchParams?: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const params = await searchParams
  const usuario = await requirePermissao('pdv')
  // Quem não é master vende pelo depósito padrão da loja (trava também no servidor,
  // em finalizarVenda → lib/pdv-deposito.ts).
  const souMaster = await permissoesEfetivas(usuario.id).then((p) => p.isMaster).catch(() => false)
  const pedidoEntrada = typeof params?.pedidoApp === 'string' && typeof params.unidade === 'string'
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(params.pedidoApp)
    && process.env.PEDIDOS_APP_PDV_ENABLED === 'true'
    ? { pedidoId: params.pedidoApp, unidade: params.unidade } : null
  const erroPedidoEntrada = params?.pedidoApp !== undefined && !pedidoEntrada
    ? 'Link de pedido inválido ou atendimento do App indisponível.' : null
  const supabase = await createServiceClient()

  const hoje = hojeSP()

  // Produtos (7.983) e clientes (2.397) NÃO são mais embutidos no HTML — o PDV busca
  // sob demanda no servidor conforme digita (buscarProdutosPDV/buscarClientesPDV). Idem
  // os itens de tabela de preço (45k, buscarItensTabela). Isso derruba o payload do PDV.
  const [{ count: totalProdutos }, { data: formas }, { data: depositos }, { data: tabelas }, { data: lojas }, { data: maquinas }, { data: bairrosData }, { data: entregasData }] = await Promise.all([
    supabase.from('produtos').select('id', { count: 'exact', head: true }).eq('ativo', true),
    supabase.from('formas_pagamento').select('id, nome, tipo, maquina_id, prazo_recebimento, loja_id').eq('ativo', true),
    supabase.from('depositos').select('id, nome, loja_id').order('nome'),
    supabase.from('tabelas_preco').select('id, nome, usa_preco_custo').eq('ativa', true).or(`data_inicio.is.null,data_inicio.lte.${hoje}`).or(`data_fim.is.null,data_fim.gte.${hoje}`).order('nome'),
    supabase.from('lojas').select('id, nome, razao_social, cnpj, inscricao_estadual, telefone, whatsapp, cep, endereco, numero, complemento, bairro, cidade, uf, deposito_padrao_id, tabela_padrao_id, senha_desconto, logo_url, termos_venda').eq('ativa', true).order('nome'),
    // Leitura tolerante: se a migration das "outras bandeiras" ainda não rodou, a
    // consulta falha e o PDV fica SEM máquina — aí cai no select antigo.
    (async () => {
      const comOutras = await supabase.from('maquinas_cartao')
        .select('id, nome, taxa_debito, taxas_credito, max_parcelas, taxa_debito_outras, taxas_credito_outras')
        .eq('ativo', true).order('nome')
      if (!comOutras.error) return comOutras
      return supabase.from('maquinas_cartao')
        .select('id, nome, taxa_debito, taxas_credito, max_parcelas')
        .eq('ativo', true).order('nome')
    })(),
    // bairros de entrega por loja — pra selecionar endereço na venda (Retirada/Entrega)
    supabase.from('bairros_entrega').select('id, nome, loja_id').eq('ativo', true).order('nome'),
    // horários de entrega por rota (centro/bairro/itaipava) — Configurações
    supabase.from('configuracoes').select('valor').eq('chave', 'entregas').maybeSingle(),
  ])
  const bairrosPorLoja: Record<string, string[]> = {}
  for (const b of bairrosData ?? []) (bairrosPorLoja[b.loja_id] ??= []).push(b.nome)
  const horariosEntregas = (entregasData?.valor ?? {}) as Record<string, { semana?: string; sabado?: string }>

  // IMEIs vêm junto do resultado da busca de produto (buscarProdutosPDV) — começa vazio.
  const seriesPorProduto: Record<string, Record<string, string[]>> = {}

  // Preços por tabela começam VAZIOS — o PDV carrega os itens da tabela escolhida
  // sob demanda (buscarItensTabela). "Preço Padrão" (default) nem precisa disso.
  const precosPorTabela: Record<string, Record<string, { qtd_min: number; preco: number }[]>> = {}

  // Quais tabelas os clientes REALMENTE usam. O PDV pré-carrega só essas em segundo
  // plano (equipe: "trocar de tabela demora") — sem isso ele baixaria as 7 tabelas
  // (45 mil linhas), sendo que metade não é usada por ninguém.
  const pessoasComTabela = await fetchAll<{ tabela_preco_id: string | null }>(
    (from, to) => supabase.from('pessoas').select('tabela_preco_id').not('tabela_preco_id', 'is', null).range(from, to),
  )
  const tabelasUsadas = [...new Set(pessoasComTabela.map((p) => p.tabela_preco_id).filter(Boolean))] as string[]

  // Busca promoções ativas hoje (todos os tipos de uma vez)
  const { data: promocoesAtivas } = await supabase
    .from('promocoes')
    .select('id, nome, tipo, quantidade_x, quantidade_y, valor')
    .eq('ativa', true)
    .or(`data_inicio.is.null,data_inicio.lte.${hoje}`)
    .or(`data_fim.is.null,data_fim.gte.${hoje}`)

  const promosAtivas = promocoesAtivas ?? []
  const promoById = new Map(promosAtivas.map(p => [p.id, p]))

  // Faixas das promoções que usam quantidade ativa → mapa promo_id → faixas[].
  // progressivo = preço da UNIDADE; venda casada = preço do CONJUNTO.
  const faixasPorPromo: Record<string, { quantidade_minima: number; preco: number }[]> = {}
  const idsComFaixa = promosAtivas.filter(p => p.tipo === 'progressivo' || p.tipo === 'venda_casada').map(p => p.id)
  if (idsComFaixa.length > 0) {
    const { data: faixas } = await supabase
      .from('faixas_promocao')
      .select('promocao_id, quantidade_minima, preco')
      .in('promocao_id', idsComFaixa)
      .order('quantidade_minima')
    for (const f of (faixas ?? []) as { promocao_id: string; quantidade_minima: number; preco: number }[]) {
      ;(faixasPorPromo[f.promocao_id] ??= []).push({ quantidade_minima: f.quantidade_minima, preco: f.preco })
    }
  }

  // Tabelas em que cada promoção vale (vazio = todas). Tolerante à migration ainda
  // não aplicada: se a tabela não existe, ninguém tem restrição → vale em todas.
  const tabelasPorPromo: Record<string, string[]> = {}
  if (promosAtivas.length > 0) {
    const { data: vinc } = await supabase
      .from('promocao_tabelas')
      .select('promocao_id, tabela_id')
      .in('promocao_id', promosAtivas.map(p => p.id))
    for (const v of (vinc ?? []) as { promocao_id: string; tabela_id: string }[]) {
      ;(tabelasPorPromo[v.promocao_id] ??= []).push(v.tabela_id)
    }
  }

  // Mapa unificado: produto_id → todas as promoções ativas que o incluem
  const promosPorProduto: Record<string, PromoInfo[]> = {}
  if (promosAtivas.length > 0) {
    const { data: itensAtivos } = await supabase
      .from('itens_promocao')
      .select('produto_id, preco_promocional, promocao_id')
      .in('promocao_id', promosAtivas.map(p => p.id))

    // Produtos de cada promoção, na ordem em que aparecem: é o CONJUNTO da venda
    // casada (quem precisa estar no carrinho junto para a promoção valer).
    const produtosPorPromo: Record<string, string[]> = {}
    for (const it of (itensAtivos ?? []) as { produto_id: string; promocao_id: string }[]) {
      ;(produtosPorPromo[it.promocao_id] ??= []).push(it.produto_id)
    }

    for (const it of (itensAtivos ?? []) as { produto_id: string; preco_promocional: number | null; promocao_id: string }[]) {
      const promo = promoById.get(it.promocao_id)
      if (!promo) continue
      if (!promosPorProduto[it.produto_id]) promosPorProduto[it.produto_id] = []
      const usaFaixa = promo.tipo === 'progressivo' || promo.tipo === 'venda_casada'
      promosPorProduto[it.produto_id].push({
        id: promo.id,
        nome: promo.nome,
        tipo: promo.tipo as PromoInfo['tipo'],
        preco_promocional: it.preco_promocional,
        x: promo.quantidade_x,
        y: promo.quantidade_y,
        valor: promo.valor,
        faixas: usaFaixa ? (faixasPorPromo[promo.id] ?? []) : undefined,
        combo: promo.tipo === 'venda_casada' ? [...new Set(produtosPorPromo[promo.id] ?? [])] : undefined,
        tabelas: tabelasPorPromo[promo.id],
      })
    }
  }

  // Há promoção de BRINDE viva hoje? (tela→película e/ou brinde único). Só liga o
  // painel de brinde do PDV. Quem autoriza a linha de R$ 0,00 é o finalizarVenda.
  const { data: promosBrinde } = await supabase
    .from('promocoes')
    .select('id')
    .eq('ativa', true)
    .in('tipo', ['brinde_pelicula', 'brinde_total'])
    .or(`data_inicio.is.null,data_inicio.lte.${hoje}`)
    .or(`data_fim.is.null,data_fim.gte.${hoje}`)
  const brindeCampanha = (promosBrinde ?? []).length > 0

  // Restrição/padrão de lojas por usuário (Config PDV do perfil)
  const cfg = await configPdvUsuario(supabase)
  let lojasVisiveis = lojas ?? []
  if (cfg?.lojasPermitidas?.length) {
    lojasVisiveis = lojasVisiveis.filter((l) => cfg.lojasPermitidas.includes(l.id))
  }
  // loja padrão do usuário vai pra frente (vira o lojas[0] que o PDV usa de default)
  if (cfg?.pdvLojaId && lojasVisiveis.some((l) => l.id === cfg.pdvLojaId)) {
    lojasVisiveis = [...lojasVisiveis].sort((a, b) => (a.id === cfg.pdvLojaId ? -1 : b.id === cfg.pdvLojaId ? 1 : 0))
  }
  // LOJA ATIVA MANDA (09/12/2026): o PDV tinha seletor próprio de loja e ainda
  // restaurava a última loja usada no navegador (localStorage). Quem estava logado em
  // Teresópolis vendia do estoque de Petrópolis — a peça baixava na loja errada e a
  // venda entrava no caixa da outra loja. Agora o PDV só conhece a loja ATIVA do
  // seletor do topo; para vender na outra loja, troca lá em cima (grava o cookie) e a
  // tela recarrega.
  const lojaAtiva = await lojaAtivaDoCookie()
  if (lojaAtiva && lojasVisiveis.some((l) => l.id === lojaAtiva)) {
    lojasVisiveis = lojasVisiveis.filter((l) => l.id === lojaAtiva)
  }
  const idsVisiveis = new Set(lojasVisiveis.map((l) => l.id))
  const depositosVisiveis = (depositos ?? []).filter((d) => !d.loja_id || idsVisiveis.has(d.loja_id))

  // Tabelas de preço visíveis pro usuário (vazio = todas; Preço Padrão sempre existe)
  let tabelasVisiveis = tabelas ?? []
  if (cfg?.tabelasPermitidas?.length) {
    tabelasVisiveis = tabelasVisiveis.filter((t) => t.usa_preco_custo || cfg.tabelasPermitidas.includes(t.id))
  }

  // Ordem fixa das formas de pagamento no PDV (as não listadas caem no fim, alfabético)
  const ORDEM_FORMAS = ['PIX', 'Dinheiro', 'Crédito Loja (Fiado)', 'Cartão de Débito', 'Cartão de Crédito']
  const formasOrdenadas = (formas ?? []).slice().sort((a, b) => {
    const ia = ORDEM_FORMAS.indexOf(a.nome)
    const ib = ORDEM_FORMAS.indexOf(b.nome)
    return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib) || a.nome.localeCompare(b.nome)
  })

  // ENCOMENDAS DA LOJA ATIVA — dois usos no PDV, com regras diferentes:
  //  - aChegar: encomenda aberta ou comprada, que ainda vai chegar. É a resposta para
  //    "meu pedido chegou?" no balcão.
  //  - chegaram: já chegou e o cliente não levou (status aprovada). O bloco verde do
  //    PDV mostra só as dos últimos 30 dias e as que têm sinal sem destino; a lista
  //    inteira fica no botão ENCOMENDAS COMPRADAS e na tela Estoque → Encomendas.
  //    Antes o bloco mostrava 50 de uma vez (103 encomendas em 28/12/2026) e empurrava
  //    a venda para baixo.
  let aChegar: EncomendaPDV[] = []
  let chegaram: EncomendaPDV[] = []
  try {
    const lojaEncomenda = lojaAtiva ?? cfg?.pdvLojaId ?? null
    let q = supabase.from('encomendas')
      .select('id, pessoa_nome, item_nome, quantidade, valor_venda, sinal, sinal_destino, status, chegou_em, created_at')
      .in('status', ['aberta', 'comprada', 'aprovada'])
      .order('created_at', { ascending: false })
      .limit(300)
    if (lojaEncomenda) q = q.eq('loja_id', lojaEncomenda)
    const { data } = await q
    const lista = (data ?? []) as EncomendaPDV[]
    aChegar = lista.filter((e) => e.status === 'aberta' || e.status === 'comprada')
    chegaram = lista.filter((e) => e.status === 'aprovada')
  } catch { /* aviso é extra: falhar aqui não pode derrubar o PDV */ }

  // Bloco verde: só o que pede ação agora — chegou nos últimos 30 dias, ou tem sinal
  // em aberto sem destino (dinheiro devido ao cliente, não pode sair de vista).
  const corte30 = new Date(Date.parse(hoje + 'T00:00:00Z') - 30 * 86400000).toISOString().slice(0, 10)
  const chegadasUrgentes = chegaram.filter((e) =>
    (e.chegou_em ?? '').slice(0, 10) >= corte30 || (Number(e.sinal ?? 0) > 0 && !e.sinal_destino))

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">PDV — Frente de Caixa</h2>
          <p className="text-sm text-gray-400 mt-0.5">{totalProdutos ?? 0} produtos disponíveis</p>
        </div>
        <div className="flex items-start gap-2">
          <NovaEncomenda lojaId={cfg?.pdvLojaId ?? null} lojas={lojasVisiveis.map((l) => ({ id: l.id, nome: l.nome }))} />
          <EncomendasPDV aChegar={aChegar} chegaram={chegaram} />
        </div>
      </div>

      {chegadasUrgentes.length > 0 && (
        <div className="rounded-2xl border-2 border-emerald-300 bg-emerald-50 p-4">
          <p className="text-sm font-bold text-emerald-900">
            🔔 ENCOMENDAS QUE CHEGARAM — avisar o cliente ({chegadasUrgentes.length})
            {chegaram.length > chegadasUrgentes.length && (
              <span className="ml-2 text-xs font-medium text-emerald-700">
                de {chegaram.length} no total · veja todas em ENCOMENDAS COMPRADAS
              </span>
            )}
          </p>
          <ul className="mt-2 space-y-1">
            {chegadasUrgentes.slice(0, 12).map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-2 text-sm text-emerald-900">
                <span className="font-semibold">{e.pessoa_nome}</span>
                <span className="text-emerald-700">· {e.item_nome} ({e.quantidade} un)</span>
                {e.chegou_em && <span className="text-xs text-emerald-600">chegou {formatDate(e.chegou_em)}</span>}
              </li>
            ))}
          </ul>
          {chegadasUrgentes.length > 12 && (
            <p className="mt-1.5 text-xs text-emerald-700">
              mostrando as 12 mais antigas · as outras {chegadasUrgentes.length - 12} estão em ENCOMENDAS COMPRADAS
            </p>
          )}
          <p className="mt-2 text-xs text-emerald-700">
            O aviso só sai quando a encomenda for marcada como entregue no Estoque → Encomendas, ou quando a venda do mesmo
            cliente com o mesmo produto sair aqui no PDV.
          </p>
        </div>
      )}

      <PDVClient
        pedidoEntrada={pedidoEntrada}
        erroPedidoEntrada={erroPedidoEntrada}
        produtos={[]}
        formas={formasOrdenadas}
        pessoas={[]}
        depositos={depositosVisiveis}
        lojas={lojasVisiveis.map(({ senha_desconto, ...l }) => ({ ...l, exige_senha_desconto: !!senha_desconto }))}
        lojasTodas={(lojas ?? []).filter((l) => !cfg?.lojasPermitidas?.length || cfg.lojasPermitidas.includes(l.id)).map(({ id, nome }) => ({ id, nome }))}
        depositoInicial={cfg?.pdvDepositoId ?? undefined}
        podeTrocarDeposito={souMaster}
        maquinas={maquinas ?? []}
        tabelas={tabelasVisiveis}
        precosPorTabela={precosPorTabela}
        tabelasUsadas={tabelasUsadas}
        promosPorProduto={promosPorProduto}
        seriesPorProduto={seriesPorProduto}
        bairrosPorLoja={bairrosPorLoja}
        horariosEntregas={horariosEntregas}
        brindeCampanha={brindeCampanha}
      />
    </div>
  )
}
