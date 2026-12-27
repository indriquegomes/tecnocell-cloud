// Tabela de preços em PDF para mandar ao cliente. O servidor entrega a tabela
// inteira (nome, código, categoria, preço) e quem escolhe o que vai no papel é
// quem está na tela: busca a peça, marca categoria inteira ou item por item.
// O PDF é o print do navegador — não há lib de PDF no projeto.
// Sem custo, sem margem e sem preço zerado: é papel que vai para fora da loja.
import { createServiceClient, fetchAll } from '@/lib/supabase/server'
import { hojeSP } from '@/lib/utils'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { TabelaPdfClient, type ItemPdf } from './TabelaPdfClient'

// Produto de mentira usado para ocupar gaveta/cadastro não entra em tabela de cliente.
const ehLixo = (nome: string) => /(^|\s)(GAVETA|BATERIA|FRONTAL)\s+LIVRE$/i.test(nome) || /CADASTRO INATIVO/i.test(nome)

const brData = (d: string | null) => (d ? d.split('-').reverse().join('/') : null)

export default async function TabelaPrecoPdf({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ cliente?: string; condicao?: string }>
}) {
  const { id } = await params
  const { cliente, condicao } = await searchParams
  const supabase = await createServiceClient()

  const { data: tabela } = await supabase
    .from('tabelas_preco')
    .select('id, nome, ativa, data_inicio, data_fim, usa_preco_custo')
    .eq('id', id)
    .single()
  if (!tabela) notFound()

  // Tabela de custo é preço pago ao fornecedor: não existe PDF de cliente para ela.
  if (tabela.usa_preco_custo) {
    return (
      <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-800">
        <b>{tabela.nome.trim()}</b> é tabela de custo. Ela não vira PDF de cliente — escolha a tabela de venda dele.
      </div>
    )
  }

  const itens = await fetchAll((from, to) => supabase
    .from('itens_tabela_preco')
    .select('produto_id, preco, quantidade_minima, produtos(nome, codigo, categoria)')
    .eq('tabela_id', id)
    .order('id')
    .range(from, to))

  // Um produto pode ter preço por faixa de quantidade: vale a faixa de menor
  // quantidade (a que qualquer comprador alcança).
  const porProduto = new Map<string, ItemPdf>()
  for (const i of itens ?? []) {
    const p = (Array.isArray(i.produtos) ? i.produtos[0] : i.produtos) as unknown as
      { nome: string; codigo: string | null; categoria: string | null } | null
    if (!p?.nome || ehLixo(p.nome) || !(Number(i.preco) > 0)) continue
    const minimo = Number(i.quantidade_minima ?? 1)
    const atual = porProduto.get(i.produto_id)
    if (atual && minimo >= atual.minimo) continue
    // O agrupamento é a CATEGORIA do produto (é como o sistema já classifica:
    // FRONTAL 1.151, BATERIA 536...). Filtrar por pedaço do nome pegaria
    // "CAMERA FRONTAL" e "TAMPA BATERIA", que não são tela nem bateria.
    const categoria = String(p.categoria ?? '').split('|').map((c) => c.trim()).filter(Boolean)[0] ?? 'SEM CATEGORIA'
    porProduto.set(i.produto_id, {
      id: i.produto_id,
      nome: p.nome,
      codigo: (p.codigo ?? '').trim(),
      categoria,
      preco: Number(i.preco),
      minimo,
    })
  }

  const lista = [...porProduto.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))

  const vigencia = tabela.data_inicio || tabela.data_fim
    ? `${brData(tabela.data_inicio) ?? 'sem início'} até ${brData(tabela.data_fim) ?? 'sem fim'}`
    : 'sempre válida'

  return (
    <div className="space-y-4">
      <Link href={`/painel/tabelas-preco/${id}`} className="inline-flex items-center gap-1.5 text-sm text-gray-400 hover:text-gray-600 print:hidden">
        <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
        </svg>
        Voltar para a tabela
      </Link>
      <TabelaPdfClient
        tabela={tabela.nome.trim()}
        vigencia={vigencia}
        hoje={hojeSP().split('-').reverse().join('/')}
        itens={lista}
        clienteInicial={cliente ?? ''}
        condicaoInicial={condicao ?? ''}
      />
    </div>
  )
}
