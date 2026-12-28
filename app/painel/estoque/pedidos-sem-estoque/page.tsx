import { createServiceClient, fetchAll } from '@/lib/supabase/server'
import { PedidosSemEstoqueClient } from './PedidosSemEstoqueClient'
import type { PedidoSemEstoque } from './actions'

// PEDIDOS QUE NÃO TEMOS — a fila do que o cliente pediu e a loja não tem.
// Alimentada pelo botão da busca do PDV ("Cliente pediu — não temos" / "não
// temos" nas peças zeradas). O dono acompanha aqui e muda a situação.
// force-dynamic: a lista tem que refletir o que foi anotado no instante anterior.
export const dynamic = 'force-dynamic'

export default async function PedidosSemEstoquePage() {
  const supabase = await createServiceClient()

  // Tabela ausente (migration não aplicada) tem que AVISAR em vez de mostrar
  // "nenhum pedido" — mesma régua da tela de Trocas.
  const { error: eTabela } = await supabase.from('pedidos_sem_estoque').select('id').limit(1)
  const migracaoFaltando = !!eTabela && /does not exist|Could not find the table/i.test(eTabela.message)

  const { data: lojas } = await supabase.from('lojas').select('id, nome')
  const nomeLoja = new Map((lojas ?? []).map((l) => [l.id as string, l.nome as string]))

  let linhas: PedidoSemEstoque[] = []
  if (!migracaoFaltando) {
    const brutos = await fetchAll<PedidoSemEstoque>((from, to) => supabase.from('pedidos_sem_estoque')
      .select('id, item_nome, produto_id, quantidade, vezes, cliente_nome, cliente_telefone, observacao, loja_id, status, created_at, ultima_vez')
      .order('ultima_vez', { ascending: false }).order('id')
      .range(from, to))
    linhas = brutos.map((l) => ({
      ...l,
      quantidade: Number(l.quantidade ?? 1),
      vezes: Number(l.vezes ?? 1),
    }))
  }

  const novos = linhas.filter((l) => l.status === 'novo').length

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">Pedidos que não temos</h2>
          <p className="text-sm text-gray-500">
            O que o cliente pediu e a loja não tem (nem cadastrado, nem em estoque). Anotado na busca do PDV.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <div className="rounded-xl border border-gray-200 bg-white px-4 py-2 shadow-sm">
            <p className="text-[11px] uppercase text-gray-500">Em aberto</p>
            <p className="text-lg font-bold tabular-nums text-[#1B6CA8]">{novos}</p>
          </div>
          <div className="rounded-xl border border-gray-200 bg-white px-4 py-2 shadow-sm">
            <p className="text-[11px] uppercase text-gray-500">Itens na lista</p>
            <p className="text-lg font-bold tabular-nums text-gray-800">{linhas.length}</p>
          </div>
        </div>
      </div>

      {migracaoFaltando ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          A lista ainda não existe no banco. Rode a migration
          <code className="mx-1 rounded bg-white px-1">supabase/migrations/2026-12-28-pedidos-sem-estoque.sql</code>
          no SQL Editor do Supabase para a tela começar a funcionar.
        </div>
      ) : (
        <PedidosSemEstoqueClient linhas={linhas} lojas={(lojas ?? []).map((l) => ({ id: l.id as string, nome: l.nome as string }))} />
      )}
    </div>
  )
}
