import { createServiceClient, podeAcao } from '@/lib/supabase/server'
import { Paginacao } from '@/components/Paginacao'
import { IconPackage } from '@/components/icons'
import { Dica } from '@/components/Dica'
import { CampoDinheiro } from '@/components/CampoDinheiro'
import { problemasDaEscada, MOTIVOS_ESCADA } from '@/lib/escada-preco'
import { explicarPreco, salvarPrecosDoProduto } from './actions'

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
  searchParams: Promise<{ pagina?: string; busca?: string; cat?: string; erro?: string; pendente?: string; msg?: string }>
}) {
  const params = await searchParams
  const supabase = await createServiceClient()
  const podeCusto = await podeAcao('produto_custo')
  const pagina = Math.max(1, parseInt(params.pagina ?? '1', 10) || 1)
  const busca = (params.busca ?? '').trim()
  const cat = (params.cat ?? '').trim()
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

  // Filtros do recorte: categoria e resultado da busca (null = sem filtro de busca).
  const filtroIds = idsBusca ? (idsBusca.length ? idsBusca : [SEM_RESULTADO]) : null

  let qContagem = supabase.from('v_escada_pendente').select('produto_id', { count: 'exact', head: true })
  let qLista = supabase.from('v_escada_pendente').select('produto_id, nome, categoria, custo, atacado1, atacado2, varejo')
  if (cat) {
    qContagem = qContagem.eq('categoria', cat)
    qLista = qLista.eq('categoria', cat)
  }
  if (filtroIds) {
    qContagem = qContagem.in('produto_id', filtroIds)
    qLista = qLista.in('produto_id', filtroIds)
  }

  const [{ count: total }, { count: quebradas }, { data: linhas, error }, { data: categorias }] = await Promise.all([
    qContagem,
    supabase.from('v_produto_precos_escada').select('produto_id', { count: 'exact', head: true }).eq('quebrada', true).eq('ativo', true),
    qLista.order('nome').order('produto_id').range(de, de + POR_PAGINA - 1),
    supabase.from('categorias').select('nome').order('nome'),
  ])

  const itensBase = ((linhas ?? []) as Linha[]).map((l) => ({
    ...l,
    problemas: problemasDaEscada(l),
    codigo: null as string | null,
    estoque: 0,
  }))

  // Código e estoque das peças desta página: é pelo código que a estoquista acha a peça.
  if (itensBase.length) {
    const ids = itensBase.map((i) => i.produto_id)
    const [{ data: prods }, { data: est }] = await Promise.all([
      supabase.from('produtos').select('id, codigo').in('id', ids),
      supabase.from('estoque').select('produto_id, quantidade').in('produto_id', ids),
    ])
    const codigoDe = new Map(((prods ?? []) as { id: string; codigo: string | null }[]).map((p) => [p.id, p.codigo]))
    const estoqueDe = new Map<string, number>()
    for (const e of (est ?? []) as { produto_id: string; quantidade: number | null }[]) {
      estoqueDe.set(e.produto_id, (estoqueDe.get(e.produto_id) ?? 0) + Number(e.quantidade ?? 0))
    }
    for (const it of itensBase) {
      it.codigo = codigoDe.get(it.produto_id) ?? null
      it.estoque = estoqueDe.get(it.produto_id) ?? 0
    }
  }

  // A linha que travou no salvamento aparece primeiro, com a mensagem e o campo de senha.
  const itens = params.pendente
    ? [...itensBase].sort((a, b) => (a.produto_id === params.pendente ? -1 : b.produto_id === params.pendente ? 1 : 0))
    : itensBase

  const totalFiltro = total ?? 0
  const totalPaginas = Math.max(1, Math.ceil(totalFiltro / POR_PAGINA))
  const resolvidas = Math.max(0, (quebradas ?? 0) - totalFiltro)

  const voltarParams = new URLSearchParams()
  if (busca) voltarParams.set('busca', busca)
  if (cat) voltarParams.set('cat', cat)
  if (pagina > 1) voltarParams.set('pagina', String(pagina))
  const voltar = '/painel/estoque/precos' + (voltarParams.toString() ? `?${voltarParams}` : '')
  const categoriasLista = ((categorias ?? []) as { nome: string | null }[]).map((c) => c.nome).filter(Boolean) as string[]

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <IconPackage className="h-6 w-6 shrink-0 text-[#1B6CA8]" />
        <h2 className="text-2xl font-bold text-gray-900">Preços fora da escada</h2>
        <Dica texto="Peça cujo preço quebrou a ordem custo → tabela 1 → tabela 2 → varejo. Corrija o preço aqui mesmo, ou explique a quebra (promoção, queima de estoque, venda casada, desconto para cliente, 40% da tela sem garantia)." />
      </div>

      {params.erro && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{params.erro}</div>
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
        <button type="submit" className="rounded-lg bg-[#1B6CA8] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#155a8c]">
          Filtrar
        </button>
        {(busca || cat) && (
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

        {error && (
          <div className="px-5 py-4 text-sm text-rose-600">Não foi possível carregar a lista: {error.message}</div>
        )}

        {!error && itens.length === 0 && (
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
                  {travou && (
                    <div className="w-48">
                      <label className="mb-1 block text-[11px] font-medium text-rose-600">Senha do dono</label>
                      <input
                        type="password"
                        name="senha_liberacao"
                        autoComplete="off"
                        placeholder="só se o dono liberar"
                        className="w-full rounded-lg border border-rose-200 px-3 py-2 text-sm text-gray-700"
                      />
                    </div>
                  )}
                  <button
                    type="submit"
                    className="rounded-lg bg-[#1B6CA8] px-3 py-2 text-sm font-semibold text-white transition hover:bg-[#155a8c]"
                  >
                    Salvar preço
                  </button>
                </form>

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
          params={{ ...(busca ? { busca } : {}), ...(cat ? { cat } : {}) }}
        />
      </div>
    </div>
  )
}
