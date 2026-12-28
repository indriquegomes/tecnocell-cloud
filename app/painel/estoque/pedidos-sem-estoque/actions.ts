'use server'

import { createServiceClient, requirePermissao } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { lojaAtivaDoCookie } from '@/lib/lojas-usuario'
import { normNome } from '@/lib/pix-destinos'

// PEDIDOS QUE NÃO TEMOS — o cliente pediu no balcão e a loja não tem.
//
// O vendedor registra na própria busca do PDV (dois cliques) e o dono vê a
// fila em Estoque → "Pedidos que não temos". A tabela é `pedidos_sem_estoque`
// (migration 2026-12-28): uma linha por item (nome normalizado) + loja,
// enquanto está 'novo' — pedir de novo soma em `vezes` e `quantidade` em vez
// de criar linha repetida.

export type PedidoSemEstoque = {
  id: string
  item_nome: string
  produto_id: string | null
  quantidade: number
  vezes: number
  cliente_nome: string | null
  cliente_telefone: string | null
  observacao: string | null
  loja_id: string | null
  status: string
  created_at: string
  ultima_vez: string
}

const STATUS_VALIDOS = ['novo', 'comprado', 'chegou', 'descartado'] as const

/**
 * Registra que o cliente pediu um item que a loja não tem.
 *
 * `produtoId` vem preenchido quando é falta de ESTOQUE de peça já cadastrada
 * (a busca achou a peça, mas zerada); null quando é item que nem existe no
 * cadastro. Mesmo item + mesma loja com status 'novo' não duplica: soma em
 * `vezes` e `quantidade` e atualiza última vez e o último cliente que pediu.
 */
export async function registrarPedidoSemEstoque(
  accessToken: string,
  dados: {
    itemNome: string
    produtoId?: string | null
    quantidade?: number
    observacao?: string | null
    pessoaId?: string | null
    clienteNome?: string | null
    clienteTelefone?: string | null
    /** loja ativa do PDV — se não vier, usa a loja do cookie */
    lojaId?: string | null
  },
): Promise<{ ok: boolean; erro?: string; vezes?: number; novo?: boolean }> {
  const usuario = await requirePermissao('pdv', accessToken)
  const supabase = await createServiceClient()
  const nome = (dados.itemNome ?? '').trim()
  if (nome.length < 2) return { ok: false, erro: 'Digite o nome do item que o cliente pediu.' }
  const qtd = Math.max(1, Math.round(Number(dados.quantidade ?? 1) || 1))
  const norm = normNome(nome)
  if (!norm) return { ok: false, erro: 'Item sem nome válido.' }

  const lojaId = dados.lojaId ?? (await lojaAtivaDoCookie().catch(() => null))

  // já existe pedido em aberto do mesmo item nesta loja? soma, não duplica
  let q = supabase.from('pedidos_sem_estoque')
    .select('id, vezes, quantidade')
    .eq('item_norm', norm)
    .eq('status', 'novo')
    .order('ultima_vez', { ascending: false })
    .limit(1)
  q = lojaId ? q.eq('loja_id', lojaId) : q.is('loja_id', null)
  const { data: jaTem, error: eJa } = await q.maybeSingle()
  if (eJa) return { ok: false, erro: 'A lista de pedidos ainda não existe no banco (migration 2026-12-28-pedidos-sem-estoque.sql).' }

  if (jaTem) {
    const atual = jaTem as { id: string; vezes: number | null; quantidade: number | null }
    const { error } = await supabase.from('pedidos_sem_estoque').update({
      vezes: Number(atual.vezes ?? 1) + 1,
      quantidade: Number(atual.quantidade ?? 0) + qtd,
      item_nome: nome,
      produto_id: dados.produtoId ?? undefined,
      pessoa_id: dados.pessoaId ?? undefined,
      cliente_nome: dados.clienteNome ?? undefined,
      cliente_telefone: dados.clienteTelefone ?? undefined,
      observacao: dados.observacao?.trim() || undefined,
      ultima_vez: new Date().toISOString(),
    }).eq('id', atual.id)
    if (error) return { ok: false, erro: error.message }
    revalidatePath('/painel/estoque/pedidos-sem-estoque')
    return { ok: true, vezes: Number(atual.vezes ?? 1) + 1, novo: false }
  }

  const { error } = await supabase.from('pedidos_sem_estoque').insert({
    item_nome: nome,
    item_norm: norm,
    produto_id: dados.produtoId ?? null,
    quantidade: qtd,
    vezes: 1,
    pessoa_id: dados.pessoaId ?? null,
    cliente_nome: dados.clienteNome ?? null,
    cliente_telefone: dados.clienteTelefone ?? null,
    observacao: dados.observacao?.trim() || null,
    loja_id: lojaId,
    criado_por: usuario?.id ?? null,
    status: 'novo',
  })
  if (error) return { ok: false, erro: error.message }
  revalidatePath('/painel/estoque/pedidos-sem-estoque')
  return { ok: true, vezes: 1, novo: true }
}

/** Muda a situação do pedido: novo · comprado · chegou · descartado. */
export async function marcarPedidoSemEstoque(id: string, status: string): Promise<{ ok: boolean; erro?: string }> {
  await requirePermissao('estoque')
  if (!id) return { ok: false, erro: 'Pedido não identificado.' }
  if (!(STATUS_VALIDOS as readonly string[]).includes(status)) return { ok: false, erro: 'Situação inválida.' }
  const supabase = await createServiceClient()
  const { error } = await supabase.from('pedidos_sem_estoque').update({
    status,
    resolvido_em: status === 'novo' ? null : new Date().toISOString(),
  }).eq('id', id)
  if (error) return { ok: false, erro: error.message }
  revalidatePath('/painel/estoque/pedidos-sem-estoque')
  return { ok: true }
}

/** Apaga de vez um pedido lançado errado (só some com a confirmação na tela). */
export async function excluirPedidoSemEstoque(id: string): Promise<{ ok: boolean; erro?: string }> {
  await requirePermissao('estoque')
  if (!id) return { ok: false, erro: 'Pedido não identificado.' }
  const supabase = await createServiceClient()
  const { error } = await supabase.from('pedidos_sem_estoque').delete().eq('id', id)
  if (error) return { ok: false, erro: error.message }
  revalidatePath('/painel/estoque/pedidos-sem-estoque')
  return { ok: true }
}
