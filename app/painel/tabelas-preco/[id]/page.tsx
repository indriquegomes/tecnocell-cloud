import { createServiceClient, fetchAll } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import { TabelaDetalheClient } from './TabelaDetalheClient'
import { atualizarVigencia } from '../actions'
import { SubmitButton } from '@/components/SubmitButton'

export default async function TabelaPrecoDetalhe({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const supabase = await createServiceClient()

  // produtos (picker de adicionar) NÃO são mais embutidos — o client busca sob
  // demanda (buscarProdutosParaTabela). Só os itens da tabela vêm no HTML.
  const [{ data: tabela }, itens] = await Promise.all([
    supabase.from('tabelas_preco').select('id, nome, descricao, ativa, data_inicio, data_fim, usa_preco_custo').eq('id', id).single(),
    fetchAll((from, to) => supabase
      .from('itens_tabela_preco')
      .select('id, produto_id, preco, quantidade_minima, produtos(id, nome, preco, preco_custo)')
      .eq('tabela_id', id)
      .order('quantidade_minima')
      .order('id')
      .range(from, to)),
  ])

  if (!tabela) notFound()

  return (
    <div className="space-y-6">
      <Link href="/painel/tabelas-preco" className="inline-flex items-center gap-1.5 text-sm text-gray-400 hover:text-gray-600">
        <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
        </svg>
        Tabelas de Preço
      </Link>

      {/* PDF que vai para o cliente: escolhe as categorias, imprime ou salva.
          Tabela de custo não vira papel de cliente. */}
      {!tabela.usa_preco_custo && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3 shadow-sm">
          <div>
            <div className="text-sm font-semibold text-gray-800">Tabela em PDF para o cliente</div>
            <div className="text-xs text-gray-500">Só preço de venda ({tabela.nome.trim()}), agrupado por categoria. Sem custo e sem margem.</div>
          </div>
          <Link href={`/painel/tabelas-preco/${id}/pdf`} target="_blank"
            className="rounded-lg bg-[#1B6CA8] px-4 py-1.5 text-sm font-semibold text-white hover:bg-[#155a8a] transition">
            ⬇️ Gerar PDF
          </Link>
        </div>
      )}

      {/* Vigência */}
      {tabela.usa_preco_custo ? <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-800">🔒 Custos sincronizados automaticamente pelo cadastro dos produtos.</div> : <form action={atualizarVigencia.bind(null, id)} className="flex flex-wrap items-end gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3 shadow-sm">
        <span className="text-xs font-semibold uppercase tracking-wide text-gray-400 self-center">Vigência</span>
        <div>
          <label className="mb-1 block text-[11px] text-gray-500">Válida de</label>
          <input name="data_inicio" type="date" defaultValue={(tabela as { data_inicio: string | null }).data_inicio ?? ''} className="field py-1.5 text-sm" />
        </div>
        <div>
          <label className="mb-1 block text-[11px] text-gray-500">até</label>
          <input name="data_fim" type="date" defaultValue={(tabela as { data_fim: string | null }).data_fim ?? ''} className="field py-1.5 text-sm" />
        </div>
        <SubmitButton pendingText="Salvando..." className="rounded-lg border border-gray-200 px-4 py-1.5 text-sm font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-60 transition">Salvar vigência</SubmitButton>
        <span className="ml-auto self-center text-[11px] text-gray-400">Vazio = sempre válida. Fora do período, o PDV não oferece a tabela.</span>
      </form>}

      <TabelaDetalheClient
        tabela={tabela}
        itens={((itens ?? []) as unknown as {
          id: string
          produto_id: string
          preco: number
          quantidade_minima: number
          produtos: { id: string; nome: string; preco: number; preco_custo: number } | null
        }[])}
      />
    </div>
  )
}
