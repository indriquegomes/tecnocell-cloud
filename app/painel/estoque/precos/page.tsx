import { createServiceClient, podeAcao, permissoesUsuarioAtual } from '@/lib/supabase/server'
import { Paginacao } from '@/components/Paginacao'
import { IconPackage } from '@/components/icons'
import { Dica } from '@/components/Dica'
import { CampoDinheiro } from '@/components/CampoDinheiro'
import { formatBRL } from '@/lib/utils'
import { temPermissao } from '@/lib/permissoes'
import { problemasDaEscada, MOTIVOS_ESCADA } from '@/lib/escada-preco'
import { explicarPreco, salvarPrecosDoProduto } from './actions'
import { AjudaEscada } from './AjudaEscada'

// Aviso da escada de preço: peças cujo preço quebrou a ordem
// custo → tabela 1 → tabela 2 → varejo. A peça só sai daqui quando o preço é
// corrigido NA PRÓPRIA LINHA (edição rápida) ou quando alguém explica a quebra
// (promoção, queima de estoque, venda casada, desconto para cliente ou os 40% da
// tela sem garantia).
//
// O filtro do banco (view v_escada_pendente) faz o corte grosso; o texto que
// explica QUAL degrau furou sai de `problemasDaEscada` — mesma regra dos dois lados.
const POR_PAGINA = 50
const SEM_RESULTADO = '__sem_resultado__'

type Linha = {
  produto_id: string
  nome: string
  categoria: string | null
  custo: number | null
  atacado1: number | null
  atacado2: number | null
  varejo: number | null
}

export default async function PrecosForaDaEscadaPage({
  searchParams,
}: {
  searchParams: Promise<{ pagina?: string; busca?: string; cat?: string; estoque?: string; erro?: string; pendente?: string; msg?: string }>
}) {
  const params = await searchParams
  const supabase = await createServiceClient()
  const { permissoes, isMaster } = await permissoesUsuarioAtual()
  // quem muda preço nesta tela: dono e quem tem a permissão de produtos (a estoquista)
  const podePreco = temPermissao(permissoes, 'produtos', isMaster)
  const podeCusto = await podeAcao('produto_custo')
  const pagina = Math.max(1, parseInt(params.pagina ?? '1', 10) || 1)
  const busca = (params.busca ?? '').trim()
  const cat = (params.cat ?? '').trim()
  // Padrão da tela = SÓ QUEM TEM ESTOQUE (decisão do dono, 30/12): a fila da
  // estoquista cai de ~2.650 para ~1.820 e as peças que não existem na prateleira
  // ficam a um clique, em "todo o catálogo".
  const soComEstoque = params.estoque !== '0'
  const de = (pagina - 1) * POR_PAGINA

  // Busca por CÓDIGO ou NOME (a estoquista trabalha pelo código): resolve os ids no
  // catálogo e recorta a lista do aviso por eles.
  let idsBusca: string[] | null = null
  if (busca) {
    const padrao = busca.replace(/[,()]/g, ' ').trim()
    const { data: achados } = await supabase
      .from('produtos')
      .select('id')
      .or(`codigo.ilike.%${padrao}%,nome.ilike.%${padrao}%`)
      .limit(300)
    idsBusca = ((achados ?? []) as { id: string }[]).map((p) => p.id)
  }
  const filtroIds = idsBusca ? (idsBusca.length ? idsBusca : [SEM_RESULTADO]) : null

  // `novas` = a view já tem `estoque` e `folga` (migration 2026-12-30). Sem ela a lista
  // ainda funciona em ordem de nome e sem o filtro de estoque — só avisa que falta o SQL.
  const carregar = async (novas: boolean) => {
    let qContagem = supabase.from('v_escada_pendente').select('produto_id', { count: 'exact', head: true })
    let qLista = supabase.from('v_escada_pendente').select('*')
    if (cat) {
      qContagem = qContagem.eq('categoria', cat)
      qLista = qLista.eq('categoria', cat)
    }
    if (filtroIds) {
      qContagem = qContagem.in('produto_id', filtroIds)
      qLista = qLista.in('produto_id', filtroIds)
    }
    if (novas && soComEstoque) {
      qContagem = qContagem.gt('estoque', 0)
      qLista = qLista.gt('estoque', 0)
    }
    // gravidade = custo − varejo: primeiro o que vende abaixo do custo, e quanto maior
    // o buraco, mais em cima. Sem a coluna nova, ordem de nome.
    if (novas) qLista = qLista.order('folga', { ascending: false }).order('nome').order('produto_id')
    else qLista = qLista.order('nome').order('produto_id')
    const [{ count, error }, lista] = await Promise.all([qContagem, qLista.range(de, de + POR_PAGINA - 1)])
    return { total: count ?? 0, linhas: lista.data, error: error ?? lista.error }
  }

  let consulta = await carregar(true)
  let avisoSql = ''
  if (consulta.error && /42703|does not exist/i.test(consulta.error.message)) {
    avisoSql = 'A ordem por gravidade e o filtro de estoque precisam do SQL novo (supabase/migrations/2026-12-30-escada-preco-estoque-gravidade.sql colado no SQL Editor). Enquanto isso a lista sai por ordem de nome.'
    consulta = await carregar(false)
  }

  const [{ count: quebradas }, { data: categorias }, { count: pendentesTotal }] = await Promise.all([
    supabase.from('v_produto_precos_escada').select('produto_id', { count: 'exact', head: true }).eq('quebrada', true).eq('ativo', true),
    supabase.from('categorias').select('nome').order('nome'),
    supabase.from('v_escada_pendente').select('produto_id', { count: 'exact', head: true }),
  ])

  const erroLista = consulta.error
  const brutos = ((consulta.linhas ?? []) as unknown as (Linha & { estoque?: number })[]).map((l) => ({
    ...l,
    problemas: problemasDaEscada(l),
    codigo: null as string | null,
    estoque: Number(l.estoque ?? 0),
  }))
  // Linha que a regra nova já não acusa (arredondamento de vitrine) só aparece
  // enquanto a view não receber o SQL novo — aí ela é escondida e o aviso explica.
  const escondidas = brutos.filter((i) => i.problemas.length === 0).length
  const itensBase = brutos.filter((i) => i.problemas.length > 0)
  if (escondidas > 0 && !avisoSql) {
    avisoSql = `A lista ainda contava ${escondidas} peça${escondidas === 1 ? '' : 's'} só por arredondamento de vitrine (varejo um fiapo abaixo da tabela 2). Elas já estão escondidas aqui, mas o contador só acerta depois de colar o SQL supabase/migrations/2026-12-30-escada-preco-tolerancia.sql no SQL Editor.`
  }

  // Código das peças desta página (a estoquista acha pela prateleira, não pelo nome).
  if (itensBase.length) {
    const ids = itensBase.map((i) => i.produto_id)
    const { data: prods } = await supabase.from('produtos').select('id, codigo').in('id', ids)
    const codigoDe = new Map(((prods ?? []) as { id: string; codigo: string | null }[]).map((p) => [p.id, p.codigo]))
    for (const it of itensBase) it.codigo = codigoDe.get(it.produto_id) ?? null
  }

  // A linha que travou no salvamento aparece primeiro, com a mensagem.
  const itens = params.pendente
    ? [...itensBase].sort((a, b) => (a.produto_id === params.pendente ? -1 : b.produto_id === params.pendente ? 1 : 0))
    : itensBase

  const totalFiltro = consulta.total
  const totalPaginas = Math.max(1, Math.ceil(totalFiltro / POR_PAGINA))
  const resolvidas = Math.max(0, (quebradas ?? 0) - (pendentesTotal ?? 0))

  const voltarParams = new URLSearchParams()
  if (busca) voltarParams.set('busca', busca)
  if (cat) voltarParams.set('cat', cat)
  voltarParams.set('estoque', soComEstoque ? '1' : '0')
  if (pagina > 1) voltarParams.set('pagina', String(pagina))
  const voltar = '/painel/estoque/precos' + (voltarParams.toString() ? `?${voltarParams}` : '')
  const categoriasLista = ((categorias ?? []) as { nome: string | null }[]).map((c) => c.nome).filter(Boolean) as string[]
  const paramsPaginacao: Record<string, string> = {
    ...(busca ? { busca } : {}),
    ...(cat ? { cat } : {}),
    ...{ estoque: soComEstoque ? '1' : '0' },
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <IconPackage className="h-6 w-6 shrink-0 text-[#1B6CA8]" />
        <h2 className="text-2xl font-bold text-gray-900">Preços fora da escada</h2>
        <Dica texto="Peça cujo preço quebrou a ordem custo → tabela 1 → tabela 2 → varejo. Corrija o preço aqui mesmo, ou explique a quebra (promoção, queima de estoque, venda casada, desconto para cliente, 40% da tela sem garantia)." />
        <a
          href={`/painel/estoque/precos/exportar?estoque=${soComEstoque ? '1' : '0'}`}
          className="ml-auto rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
        >
          Baixar em Excel
        </a>
      </div>

      <AjudaEscada />

      {params.erro && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{params.erro}</div>
      )}
      {avisoSql && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">{avisoSql}</div>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <div className={`rounded-2xl border p-5 shadow-sm ${totalFiltro > 0 ? 'border-amber-200 bg-amber-50' : 'border-emerald-200 bg-emerald-50'}`}>
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-gray-500">Faltam corrigir aqui</p>
          <p className={`mt-2 text-3xl font-extrabold tabular-nums ${totalFiltro > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>{totalFiltro.toLocaleString('pt-BR')}</p>
          <p className="mt-1 text-xs text-gray-500">{totalFiltro > 0 ? 'peças sem preço em ordem nem explicação' : 'tudo em ordem ✓'}</p>
        </div>
        <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-gray-500">Fora da escada no catálogo</p>
          <p className="mt-2 text-3xl font-extrabold tabular-nums text-gray-900">{(quebradas ?? 0).toLocaleString('pt-BR')}</p>
          <p className="mt-1 text-xs text-gray-500">peças ativas</p>
        </div>
        <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-gray-500">Já corrigidas ou explicadas</p>
          <p className="mt-2 text-3xl font-extrabold tabular-nums text-gray-900">{resolvidas.toLocaleString('pt-BR')}</p>
          <p className="mt-1 text-xs text-gray-500">saíram do aviso</p>
        </div>
      </div>

      <form method="GET" className="flex flex-wrap items-end gap-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
        <div className="min-w-[240px] flex-1">
          <label className="mb-1 block text-xs font-medium text-gray-500">Buscar por código ou nome</label>
          <input
            name="busca"
            defaultValue={busca}
            placeholder="ex: 01912 ou FRONTAL SAMSUNG A30S"
            className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-700"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-gray-500">Categoria</label>
          <select name="cat" defaultValue={cat} className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-700">
            <option value="">Todas</option>
            {categoriasLista.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-gray-500">Estoque</label>
          <select name="estoque" defaultValue={soComEstoque ? '1' : '0'} className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-700">
            <option value="1">Só quem tem estoque</option>
            <option value="0">Todo o catálogo</option>
          </select>
        </div>
        <button type="submit" className="rounded-lg bg-[#1B6CA8] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#155a8c]">
          Filtrar
        </button>
        {(busca || cat || !soComEstoque) && (
          <a href="/painel/estoque/precos" className="text-sm text-gray-500 hover:text-gray-700">Limpar filtro</a>
        )}
      </form>

      <div className="rounded-2xl border border-gray-200 bg-white shadow-sm">
        <div className="border-b border-gray-100 px-5 py-3.5">
          <h3 className="text-sm font-semibold text-gray-800">Peças para corrigir</h3>
          <p className="mt-1 text-xs text-gray-400">
            Corrija o preço na linha e clique em Salvar preço — a peça sai da lista na hora. Se não for preço errado, escolha o motivo e escreva a explicação.
          </p>
        </div>

        {erroLista && (
          <div className="px-5 py-4 text-sm text-rose-600">Não foi possível carregar a lista: {erroLista.message}</div>
        )}

        {!erroLista && itens.length === 0 && (
          <div className="px-5 py-8 text-center text-sm text-emerald-700">
            Nenhuma peça esperando correção{busca || cat ? ' neste filtro' : ''}. ✓
          </div>
        )}

        <div className="divide-y divide-gray-50">
          {itens.map((it) => {
            const travou = params.pendente === it.produto_id
            return (
              <div key={it.produto_id} className={`px-5 py-4 ${travou ? 'bg-rose-50/60' : ''}`}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-sm font-medium text-gray-800">
                    <span className="mr-2 rounded bg-gray-100 px-1.5 py-0.5 text-xs font-semibold tabular-nums text-gray-600">{it.codigo ?? '—'}</span>
                    {it.nome}
                  </p>
                  <p className="shrink-0 text-[11px] uppercase tracking-wide text-gray-400">
                    {it.categoria ?? 'sem categoria'}
                    {it.estoque > 0 && <span className="ml-2 text-emerald-600">estoque {it.estoque}</span>}
                  </p>
                </div>

                <p className="mt-1 text-xs text-amber-700">{it.problemas.map((p) => p.texto).join(' ')}</p>

                {podePreco ? (
                  <form action={salvarPrecosDoProduto} className="mt-3 flex flex-wrap items-end gap-3">
                    <input type="hidden" name="produto_id" value={it.produto_id} />
                    <input type="hidden" name="pagina" value={String(pagina)} />
                    <input type="hidden" name="voltar" value={voltar} />

                    {podeCusto && (
                      <div className="w-32">
                        <label className="mb-1 block text-[11px] font-medium text-gray-500">Custo</label>
                        <CampoDinheiro name="preco_custo" defaultValue={Number(it.custo ?? 0)} className="w-full" />
                      </div>
                    )}
                    <div className="w-32">
                      <label className="mb-1 block text-[11px] font-medium text-gray-500">Tabela 1</label>
                      <CampoDinheiro name="preco_atacado1" defaultValue={Number(it.atacado1 ?? 0)} className="w-full" />
                    </div>
                    <div className="w-32">
                      <label className="mb-1 block text-[11px] font-medium text-gray-500">Tabela 2</label>
                      <CampoDinheiro name="preco_atacado2" defaultValue={Number(it.atacado2 ?? 0)} className="w-full" />
                    </div>
                    <div className="w-32">
                      <label className="mb-1 block text-[11px] font-medium text-gray-500">Varejo</label>
                      <CampoDinheiro name="preco_varejo" defaultValue={Number(it.varejo ?? 0)} className="w-full" />
                    </div>
                    <button
                      type="submit"
                      className="rounded-lg bg-[#1B6CA8] px-3 py-2 text-sm font-semibold text-white transition hover:bg-[#155a8c]"
                    >
                      Salvar preço
                    </button>
                  </form>
                ) : (
                  <p className="mt-3 text-xs text-gray-600 tabular-nums">
                    Custo <b>{formatBRL(Number(it.custo ?? 0))}</b> · Tabela 1 <b>{it.atacado1 == null ? '—' : formatBRL(Number(it.atacado1))}</b> · Tabela 2 <b>{it.atacado2 == null ? '—' : formatBRL(Number(it.atacado2))}</b> · Varejo <b>{it.varejo == null ? '—' : formatBRL(Number(it.varejo))}</b>
                    <span className="ml-2 text-[11px] text-gray-400">(seu cargo não muda preço aqui)</span>
                  </p>
                )}

                {travou && params.msg && (
                  <p className="mt-2 text-xs text-rose-700">{params.msg}</p>
                )}

                <details className="mt-2">
                  <summary className="cursor-pointer text-xs text-gray-500 hover:text-gray-700">
                    Não é preço errado? Explicar a quebra
                  </summary>
                  <form action={explicarPreco} className="mt-2 flex flex-wrap items-center gap-2">
                    <input type="hidden" name="produto_id" value={it.produto_id} />
                    <input type="hidden" name="pagina" value={String(pagina)} />
                    <input type="hidden" name="voltar" value={voltar} />
                    <select name="motivo" required defaultValue="" className="rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-sm text-gray-700">
                      <option value="" disabled>Motivo…</option>
                      {MOTIVOS_ESCADA.map((m) => (
                        <option key={m.id} value={m.id}>{m.label}</option>
                      ))}
                    </select>
                    <input
                      name="obs"
                      required
                      minLength={5}
                      placeholder="Escreva a explicação"
                      className="min-w-[240px] flex-1 rounded-lg border border-gray-200 px-3 py-1.5 text-sm text-gray-700"
                    />
                    <button
                      type="submit"
                      className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-sm font-semibold text-amber-700 transition hover:bg-amber-100"
                    >
                      Explicar
                    </button>
                  </form>
                </details>
              </div>
            )
          })}
        </div>

        <Paginacao
          pagina={pagina}
          totalPaginas={totalPaginas}
          total={totalFiltro}
          basePath="/painel/estoque/precos"
          params={paramsPaginacao}
        />
      </div>
    </div>
  )
}
