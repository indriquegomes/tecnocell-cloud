import { createServiceClient, fetchAll, fetchAllIn, permissoesUsuarioAtual } from '@/lib/supabase/server'
import { temPermissao } from '@/lib/permissoes'
import { hojeSP } from '@/lib/utils'
import { lojasDoUsuario } from '@/lib/lojas-usuario'
import { reconciliarItensCobranca } from '@/lib/cobranca-fiado'
import { FiadosClient } from './FiadosClient'
import { ExportCsv } from '../relatorios/ExportCsv'

const semAcento = (s: string) =>
  s.normalize('NFD').split('').filter((c) => { const n = c.charCodeAt(0); return n < 768 || n > 879 }).join('').toUpperCase().trim()

export default async function FiadosPage() {
  const supabase = await createServiceClient()

  const [lancamentos, pessoas] = await Promise.all([
    fetchAll<{ id: string; codigo: number | null; descricao: string | null; pessoa_nome: string | null; pessoa_id: string | null; valor: number | null; valor_pago: number | null; data_vencimento: string | null; venda_id: string | null; loja_id: string | null; categoria: string | null; created_at: string | null }>(
      (from, to) => supabase
        .from('lancamentos')
        .select('id, codigo, descricao, pessoa_nome, pessoa_id, valor, valor_pago, data_vencimento, venda_id, loja_id, categoria, created_at')
        .eq('tipo', 'receber').eq('status', 'pendente')
        .order('id').range(from, to),
    ),
    fetchAll<{ id: string; nome: string; telefone: string | null; obs_cobranca: string | null }>(
      (from, to) => supabase.from('pessoas').select('id, nome, telefone, obs_cobranca').order('id').range(from, to),
    ),
  ])

  // telefone por nome normalizado (pra montar o link do WhatsApp)
  const telPorNome = new Map<string, string>()
  for (const p of pessoas) {
    if (p.nome && p.telefone) telPorNome.set(semAcento(p.nome), p.telefone)
  }
  // nota de cobrança por pessoa (id) — some sozinha quando a dívida zera (trigger)
  const obsPorPessoa = new Map<string, string>()
  for (const p of pessoas) {
    if (p.id && p.obs_cobranca) obsPorPessoa.set(p.id, p.obs_cobranca)
  }

  // PEÇAS de cada fiado: puxa os itens das vendas ligadas às notas, pra a cobrança
  // sair com o produto ("2x Frontal iPhone") em vez de "Fiado #152" (pedido de).
  // Em LOTES de 100 ids — .in() com muitos ids estoura a URL do PostgREST ([[bug-in-muitos-ids-url-limit]]).
  const vendaIds = [...new Set(lancamentos.map((l) => l.venda_id).filter(Boolean))] as string[]
  const pecasPorVenda = new Map<string, { nome: string; quantidade: number; valor: number }[] | null>()
  // quem vendeu (a CONTA que fez a venda), por venda — pro filtro "quem vendeu".
  // O robô rodou logado como INDRIQUE GOMES, que é uma conta REAL e separada das
  // meninas — então as vendas dele já saem no nome dessa conta. Nada de rótulo
  // "robô" fabricado: cada atendente filtra pelo nome dela e a conta do robô fica
  // numa opção à parte, porque é outra conta.
  const vendedorPorVenda = new Map<string, string>()
  const numeroPorVenda = new Map<string, number>()
  const caixaPorVenda = new Map<string, string>()
  const pessoaPorVenda = new Map<string, string | null>()

  // As lojas do usuário não dependem das vendas: sobe junto com os lotes em vez de
  // esperar a vez (era mais uma ida ao banco depois de todo o loop).
  const lojasPromise = lojasDoUsuario()
  // Lotes em PARALELO: antes cada lote de 100 vendas esperava o anterior terminar.
  // O resultado é o mesmo (cada lote grava ids diferentes nos mesmos mapas).
  const lotesVenda: string[][] = []
  for (let i = 0; i < vendaIds.length; i += 100) lotesVenda.push(vendaIds.slice(i, i + 100))
  await Promise.all(lotesVenda.map(async (lote) => {
    const [{ data: itens }, { data: vendas }, { data: devolucoes, error: erroDevolucoes }] = await Promise.all([
      supabase.from('itens_venda').select('venda_id, produto_id, quantidade, total_item, produtos(nome)').in('venda_id', lote),
      supabase.from('vendas').select('id, numero, vendedor_nome, caixa_id, pessoa_id').in('id', lote),
      supabase.from('devolucoes').select('venda_id, itens_devolucao(produto_id, quantidade, total_item)').in('venda_id', lote).eq('status', 'concluida'),
    ])
    if (erroDevolucoes) throw new Error(`Não foi possível conferir devoluções da cobrança: ${erroDevolucoes.message}`)
    const vendidos = new Map<string, { produto_id: string | null; nome: string; quantidade: number; valor: number }[]>()
    for (const it of (itens ?? []) as { venda_id: string; produto_id: string | null; quantidade: number; total_item: number; produtos: { nome: string }[] | { nome: string } | null }[]) {
      const prod = Array.isArray(it.produtos) ? it.produtos[0] : it.produtos
      const nome = prod?.nome?.trim()
      if (!nome) continue
      const arr = vendidos.get(it.venda_id) ?? []
      arr.push({ produto_id: it.produto_id, nome, quantidade: Number(it.quantidade), valor: Number(it.total_item) })
      vendidos.set(it.venda_id, arr)
    }
    const devolvidos = new Map<string, { produto_id: string | null; quantidade: number; valor: number }[]>()
    for (const dev of (devolucoes ?? []) as { venda_id: string; itens_devolucao: { produto_id: string | null; quantidade: number; total_item: number }[] }[]) {
      const arr = devolvidos.get(dev.venda_id) ?? []
      for (const item of dev.itens_devolucao ?? []) arr.push({ produto_id: item.produto_id, quantidade: Number(item.quantidade), valor: Number(item.total_item) })
      devolvidos.set(dev.venda_id, arr)
    }
    for (const [vendaId, itensVenda] of vendidos) {
      pecasPorVenda.set(vendaId, reconciliarItensCobranca(itensVenda, devolvidos.get(vendaId) ?? []))
    }
    for (const v of (vendas ?? []) as { id: string; numero: number | null; vendedor_nome: string | null; caixa_id: string | null; pessoa_id: string | null }[]) {
      if (v.numero != null) numeroPorVenda.set(v.id, v.numero)
      vendedorPorVenda.set(v.id, v.vendedor_nome?.trim() || 'Sem vendedor')
      if (v.caixa_id) caixaPorVenda.set(v.id, v.caixa_id)
      pessoaPorVenda.set(v.id, v.pessoa_id ?? null)
    }
  }))

  // Loja de cada fiado = loja da venda ligada (venda→caixa→loja; o depósito tem loja
  // NULL em alguns). Regra por permissão: gerente vê todas, atendente só a(s) dela.
  const { todasLojas, permitidas, todas: vemTodas } = await lojasPromise
  const idsPermitidos = new Set(permitidas.map((l) => l.id))
  const nomesPermitidos = permitidas.map((l) => l.nome)
  const caixaIds = [...new Set(caixaPorVenda.values())]
  const { data: caixasData } = caixaIds.length
    ? await supabase.from('caixas').select('id, loja_id').in('id', caixaIds)
    : { data: [] as { id: string; loja_id: string | null }[] }
  const nomeLoja = new Map(todasLojas.map((l) => [l.id, l.nome]))
  const lojaDoCaixa = new Map((caixasData ?? []).map((c) => [c.id, c.loja_id]))
  const lojaIdPorVenda = (vid: string | null): string | null => {
    const cx = vid ? caixaPorVenda.get(vid) : undefined
    const lj = cx ? lojaDoCaixa.get(cx) : undefined
    return lj && nomeLoja.has(lj) ? lj : null
  }

  const hoje = hojeSP()

  // agrupa por cliente + guarda as notas (lançamentos) de cada um
  type Nota = { id: string; codigo: number | null; numeroVenda: number | null; descricao: string | null; pecas: string | null; itens: { nome: string; quantidade: number; valor: number }[] | null; vendedor: string; loja: string; valor: number; valorPago: number; vencimento: string | null; venda_id: string | null; vencida: boolean; categoria: string | null; criadoEm: string | null }
  const mapa = new Map<string, { nome: string; total: number; vencido: number; qtd: number; notas: Nota[]; pessoasLojas: Set<string> }>()
  for (const l of lancamentos) {
    const nome = l.pessoa_nome?.trim() || 'Sem nome'
    const devendo = (l.valor ?? 0) - (l.valor_pago ?? 0)
    if (devendo <= 0.01) continue
    const chave = semAcento(nome)
    const atual = mapa.get(chave) ?? { nome, total: 0, vencido: 0, qtd: 0, notas: [], pessoasLojas: new Set() }
    const vencida = !!(l.data_vencimento && l.data_vencimento.slice(0, 10) < hoje)
    const lojaId = (l.loja_id && nomeLoja.has(l.loja_id) ? l.loja_id : null) ?? lojaIdPorVenda(l.venda_id)
    const loja = lojaId ? (nomeLoja.get(lojaId) ?? '') : ''
    if (!vemTodas && (!lojaId || !idsPermitidos.has(lojaId))) continue
    const pessoaId = (l.pessoa_id ?? null) || (l.venda_id ? (pessoaPorVenda.get(l.venda_id) ?? null) : null)
    if (pessoaId && lojaId) atual.pessoasLojas.add(`${pessoaId}|${lojaId}`)
    atual.total += devendo
    atual.qtd += 1
    if (vencida) atual.vencido += devendo
    const itens = l.venda_id ? (pecasPorVenda.get(l.venda_id) ?? null) : null
    const pecas = itens?.map((item) => item.nome).join(', ') ?? null
    const vendedor = (l.venda_id && vendedorPorVenda.get(l.venda_id)) || 'Sem vendedor'
    atual.notas.push({ id: l.id, codigo: l.codigo, numeroVenda: l.venda_id ? (numeroPorVenda.get(l.venda_id) ?? null) : null, descricao: l.descricao, pecas, itens, vendedor, loja, valor: devendo, valorPago: l.valor_pago ?? 0, vencimento: l.data_vencimento, venda_id: l.venda_id, vencida, categoria: l.categoria, criadoEm: l.created_at ?? null })
    mapa.set(chave, atual)
  }

  // Vale-crédito de cada cliente (pra avisar na tela que dá pra abater a dívida)
  const paresVale = new Set<string>()
  for (const c of mapa.values()) for (const k of c.pessoasLojas) paresVale.add(k)
  const valePorPessoaLoja: Record<string, number> = {}
  if (paresVale.size) {
    const pessoaIdsVale = [...new Set([...paresVale].map((k) => k.split('|')[0]).filter(Boolean))] as string[]
    if (pessoaIdsVale.length) {
      const creditos = await fetchAllIn<{ pessoa_id: string; loja_id: string | null; tipo: string; valor: number | null }>(
        pessoaIdsVale,
        // `.order('id')` NÃO é enfeite: sem ordem estável, a paginação por offset do
        // PostgREST pode repetir a mesma linha em duas páginas — e o vale do cliente
        // saía dobrado na tela e na cobrança ("Vale R$ 36" para quem tem R$ 18).
        (chunk, from, to) => supabase.from('creditos_clientes').select('id, pessoa_id, loja_id, tipo, valor').in('pessoa_id', chunk).order('id').range(from, to),
      )
      for (const c of creditos) {
        const k = `${c.pessoa_id}|${c.loja_id ?? ''}`
        const v = (c.tipo === 'uso' || c.tipo === 'estorno') ? -(c.valor ?? 0) : (c.valor ?? 0)
        valePorPessoaLoja[k] = (valePorPessoaLoja[k] ?? 0) + v
      }
    }
  }

  const clientes = [...mapa.entries()]
    .map(([chave, c]) => {
      const vale = [...c.pessoasLojas].reduce((s, k) => s + (valePorPessoaLoja[k] ?? 0), 0)
      const pessoaId = [...c.pessoasLojas].map((k) => k.split('|')[0]).filter(Boolean)[0] ?? null
      const obsCobranca = pessoaId ? (obsPorPessoa.get(pessoaId) ?? null) : null
      return { ...c, telefone: telPorNome.get(chave) ?? null, vale: Math.max(0, vale), pessoaId, obsCobranca }
    })
    .sort((a, b) => b.total - a.total)

  const totalReceber = clientes.reduce((s, c) => s + c.total, 0)
  const totalVencido = clientes.reduce((s, c) => s + c.vencido, 0)

  // lista de vendedores que têm fiado em aberto (pro seletor "quem vendeu")
  const vendedores = [...new Set(clientes.flatMap((c) => c.notas.map((n) => n.vendedor)))].sort()

  // Pix por loja pra sair na cobrança. Vem da CONTA que tem chave cadastrada
  // (hoje uma só, o PagBank, que recebe o Pix das duas lojas). Conta sem loja
  // vira o fallback "geral". Sem chave cadastrada, a mensagem sai sem o Pix,
  // como era antes. O filtro é por chave, não pelo nome: renomear a conta não
  // pode apagar o Pix da cobrança.
  const { data: contasPix } = await supabase
    .from('contas')
    .select('id, nome, chave_pix, titular, loja_id')
    .eq('ativa', true)
    .not('chave_pix', 'is', null)
  const pixPorLoja: Record<string, { chave: string; titular: string | null }> = {}
  const pixContas: { id: string; nome: string; loja: string; chave: string; titular: string | null }[] = []
  for (const c of (contasPix ?? []) as { id: string; nome: string; chave_pix: string | null; titular: string | null; loja_id: string | null }[]) {
    const nomeDaLoja = c.loja_id ? (todasLojas.find((l) => l.id === c.loja_id)?.nome ?? '') : ''
    // pra EDIÇÃO: só as contas PIX (uma por loja), com ou sem chave — assim dá
    // pra cadastrar a chave de Teresópolis na hora, sem ir nas Contas.
    pixContas.push({ id: c.id, nome: c.nome, loja: nomeDaLoja || 'Geral', chave: c.chave_pix ?? '', titular: c.titular })
    // pra COBRANÇA: só conta COM chave vira o Pix daquela loja.
    if (c.chave_pix) {
      const k = nomeDaLoja || '__geral__'
      if (!(k in pixPorLoja)) pixPorLoja[k] = { chave: c.chave_pix, titular: c.titular }
    }
  }

  // Lista achatada pro export (só nome, valor e data — sem peças)
  const linhasExport = clientes.flatMap((c) => c.notas.map((n) => ({ nome: c.nome, valor: n.valor, vencimento: n.vencimento, loja: n.loja, vendedor: n.vendedor })))

  // Editar a chave PIX da conta por aqui exige a permissão própria `chave_pix`
  // (dono e gerente). Sem ela o botão nem aparece — e a action também recusa.
  const efetivas = await permissoesUsuarioAtual().catch(() => ({ permissoes: [] as string[], isMaster: false }))
  const podeChavePix = temPermissao(efetivas.permissoes ?? [], 'chave_pix', efetivas.isMaster)

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <ExportCsv
          filename={`fiados_${hoje}.csv`}
          cols={[{ key: 'nome', label: 'Cliente' }, { key: 'valor', label: 'Valor', money: true }, { key: 'vencimento', label: 'Vencimento' }, { key: 'loja', label: 'Loja' }, { key: 'vendedor', label: 'Vendedor' }]}
          rows={linhasExport as unknown as Record<string, unknown>[]}
        />
      </div>
      <FiadosClient
        clientes={clientes}
        totalReceber={totalReceber}
        totalVencido={totalVencido}
        vendedores={vendedores}
        lojas={nomesPermitidos}
        pixPorLoja={pixPorLoja}
        pixContas={pixContas}
        podeChavePix={podeChavePix}
      />
    </div>
  )
}
