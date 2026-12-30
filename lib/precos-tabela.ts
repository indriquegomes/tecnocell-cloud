import { createHash } from 'node:crypto'
import type { createServiceClient } from '@/lib/supabase/server'

// Mesmo uuid5 do importador (carregar-tabela-preco.mjs) — o id do item de tabela é
// determinístico, então o upsert acha o existente em vez de duplicar.
export function uuid5(nome: string): string {
  const h = createHash('sha1').update(nome).digest('hex')
  return h.slice(0, 8) + '-' + h.slice(8, 12) + '-5' + h.slice(13, 16) + '-8' + h.slice(17, 20) + '-' + h.slice(20, 32)
}

export type TresPrecos = { atacado1: number; atacado2: number; varejo: number }

// Grava (upsert) o preço do produto nas 3 tabelas de venda: ATACADO1, ATACADO2 e
// VAREJO. CUSTO fica de fora — é sempre o preco_custo do produto (não se digita).
// Usado pelo cadastro de produto e pela edição rápida da tela de escada de preço.
export async function salvarPrecosTabela(
  supabase: Awaited<ReturnType<typeof createServiceClient>>,
  produtoId: string,
  precos: TresPrecos,
): Promise<void> {
  const { data: tabelas } = await supabase.from('tabelas_preco').select('id, nome').in('nome', ['ATACADO1', 'ATACADO2', 'VAREJO'])
  const valorDe = (nome: string) => (nome === 'ATACADO1' ? precos.atacado1 : nome === 'ATACADO2' ? precos.atacado2 : precos.varejo)
  const itens = (tabelas ?? []).map((t) => ({
    id: uuid5(`tecnocell:itemtabela:${t.id}:${produtoId}`),
    tabela_id: t.id,
    produto_id: produtoId,
    preco: Math.max(0, Number(valorDe(t.nome)) || 0),
    quantidade_minima: 1,
  }))
  // conflito pela chave natural (tabela_id, produto_id, quantidade_minima) — o mesmo
  // índice único que o trigger da CUSTO usa. Assim nunca duplica: a VAREJO foi importada
  // com id uuid5('tecnocell:itemtabela:VAREJO:<produto>') e bateria errado pelo id.
  const { error } = await supabase.from('itens_tabela_preco').upsert(itens, { onConflict: 'tabela_id,produto_id,quantidade_minima' })
  if (error) console.error('salvarPrecosTabela:', error.message)
}
