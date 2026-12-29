import { createServiceClient } from '@/lib/supabase/server'
import { Paginacao } from '@/components/Paginacao'
import { IconPackage } from '@/components/icons'
import { Dica } from '@/components/Dica'
import { formatBRL } from '@/lib/utils'
import { problemasDaEscada, MOTIVOS_ESCADA } from '@/lib/escada-preco'
import { explicarPreco } from './actions'

// Aviso da escada de preço: peças cujo preço quebrou a ordem
// custo → tabela 1 → tabela 2 → varejo. A peça só sai daqui com uma explicação
// (promoção, queima de estoque, venda casada, desconto para cliente ou os 40% da
// tela sem garantia) ou quando o preço é corrigido.
//
// O filtro do banco (view v_escada_pendente) faz o corte grosso; o texto que
// explica QUAL degrau furou sai de `problemasDaEscada` — mesma regra dos dois lados.
const POR_PAGINA = 50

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
  searchParams: Promise<{ pagina?: string; erro?: string }>
}) {
  const params = await searchParams
  const supabase = await createServiceClient()
  const pagina = Math.max(1, parseInt(params.pagina ?? '1', 10) || 1)
  const de = (pagina - 1) * POR_PAGINA

  const [{ count: pendentes }, { count: quebradas }, { data: linhas, error }] = await Promise.all([
    supabase.from('v_escada_pendente').select('produto_id', { count: 'exact', head: true }),
    supabase.from('v_produto_precos_escada').select('produto_id', { count: 'exact', head: true }).eq('quebrada', true).eq('ativo', true),
    supabase
      .from('v_escada_pendente')
      .select('produto_id, nome, categoria, custo, atacado1, atacado2, varejo')
      .order('nome')
      .order('produto_id')
      .range(de, de + POR_PAGINA - 1),
  ])

  const total = pendentes ?? 0
  const totalPaginas = Math.max(1, Math.ceil(total / POR_PAGINA))
  const itens = ((linhas ?? []) as Linha[]).map((l) => ({
    ...l,
    problemas: problemasDaEscada(l),
  }))
  const resolvidas = Math.max(0, (quebradas ?? 0) - total)

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <IconPackage className="h-6 w-6 shrink-0 text-[#1B6CA8]" />
        <h2 className="text-2xl font-bold text-gray-900">Preços fora da escada</h2>
        <Dica texto="Peça cujo preço quebrou a ordem custo → tabela 1 → tabela 2 → varejo. Ela só sai desta lista com uma explicação ou com o preço corrigido." />
      </div>

      {params.erro && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{params.erro}</div>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <div className={`rounded-2xl border p-5 shadow-sm ${total > 0 ? 'border-amber-200 bg-amber-50' : 'border-emerald-200 bg-emerald-50'}`}>
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-gray-500">Faltam explicar</p>
          <p className={`mt-2 text-3xl font-extrabold tabular-nums ${total > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>{total.toLocaleString('pt-BR')}</p>
          <p className="mt-1 text-xs text-gray-500">{total > 0 ? 'peças sem explicação' : 'tudo explicado ✓'}</p>
        </div>
        <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-gray-500">Fora da escada no catálogo</p>
          <p className="mt-2 text-3xl font-extrabold tabular-nums text-gray-900">{(quebradas ?? 0).toLocaleString('pt-BR')}</p>
          <p className="mt-1 text-xs text-gray-500">peças ativas</p>
        </div>
        <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-gray-500">Já explicadas ou corrigidas</p>
          <p className="mt-2 text-3xl font-extrabold tabular-nums text-gray-900">{resolvidas.toLocaleString('pt-BR')}</p>
          <p className="mt-1 text-xs text-gray-500">saíram do aviso</p>
        </div>
      </div>

      <div className="rounded-2xl border border-gray-200 bg-white shadow-sm">
        <div className="border-b border-gray-100 px-5 py-3.5">
          <h3 className="text-sm font-semibold text-gray-800">Peças para explicar</h3>
          <p className="mt-1 text-xs text-gray-400">
            Escolha o motivo, escreva a explicação e salve. Sem explicação escrita a peça continua aqui — e o aviso continua no painel.
          </p>
        </div>

        {error && (
          <div className="px-5 py-4 text-sm text-rose-600">Não foi possível carregar a lista: {error.message}</div>
        )}

        {!error && itens.length === 0 && (
          <div className="px-5 py-8 text-center text-sm text-emerald-700">Nenhuma peça esperando explicação. ✓</div>
        )}

        <div className="divide-y divide-gray-50">
          {itens.map((it) => (
            <form key={it.produto_id} action={explicarPreco} className="px-5 py-4">
              <input type="hidden" name="produto_id" value={it.produto_id} />
              <input type="hidden" name="pagina" value={String(pagina)} />

              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-sm font-medium text-gray-800">{it.nome}</p>
                <p className="shrink-0 text-[11px] uppercase tracking-wide text-gray-400">{it.categoria ?? 'sem categoria'}</p>
              </div>

              <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-500 tabular-nums">
                <span>Custo <b className="text-gray-700">{formatBRL(Number(it.custo ?? 0))}</b></span>
                <span>Tabela 1 <b className="text-gray-700">{it.atacado1 == null ? '—' : formatBRL(Number(it.atacado1))}</b></span>
                <span>Tabela 2 <b className="text-gray-700">{it.atacado2 == null ? '—' : formatBRL(Number(it.atacado2))}</b></span>
                <span>Varejo <b className="text-gray-700">{it.varejo == null ? '—' : formatBRL(Number(it.varejo))}</b></span>
              </div>

              <p className="mt-1 text-xs text-amber-700">{it.problemas.map((p) => p.texto).join(' ')}</p>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <select
                  name="motivo"
                  required
                  defaultValue=""
                  className="rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-sm text-gray-700"
                >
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
                  className="rounded-lg bg-[#1B6CA8] px-3 py-1.5 text-sm font-semibold text-white transition hover:bg-[#155a8c]"
                >
                  Explicar
                </button>
              </div>
            </form>
          ))}
        </div>

        <Paginacao
          pagina={pagina}
          totalPaginas={totalPaginas}
          total={total}
          basePath="/painel/estoque/precos"
          params={{}}
        />
      </div>
    </div>
  )
}
