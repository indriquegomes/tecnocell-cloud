'use server'

import { createServiceClient, requirePermissao } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'

function campos(formData: FormData) {
  const maxP = Math.max(1, parseInt(formData.get('max_parcelas') as string) || 1)
  let taxas: number[] = []
  try {
    taxas = (JSON.parse((formData.get('taxas_credito') as string) || '[]') as unknown[])
      .map((x) => Math.max(0, Number(x) || 0))
  } catch { /* JSON inválido → taxas vazio (preenche com 0 depois) */ }
  // garante tamanho = max_parcelas (preenche com 0 o que faltar)
  const taxasCredito = Array.from({ length: maxP }, (_, i) => taxas[i] ?? 0)
  // Outras bandeiras (não Visa/Master): crédito é tabela por parcela, como o normal.
  // Tudo zero = a máquina não tem essa tabela → null (vale a taxa normal).
  let outras: number[] = []
  try {
    outras = (JSON.parse((formData.get('taxas_credito_outras') as string) || '[]') as unknown[])
      .map((x) => Math.max(0, Number(x) || 0))
  } catch { /* JSON inválido → vazio */ }
  const taxasCreditoOutras = Array.from({ length: maxP }, (_, i) => outras[i] ?? 0)
  const temOutrasCredito = taxasCreditoOutras.some((t) => t > 0)
  const numeracaoOpcional = (v: FormDataEntryValue | null) => {
    const t = String(v ?? '').trim().replace(',', '.')
    if (!t) return null
    const n = Number(t)
    return Number.isFinite(n) && n >= 0 ? n : null
  }
  return {
    nome: (formData.get('nome') as string)?.trim() || '',
    taxa_debito: Math.max(0, parseFloat(formData.get('taxa_debito') as string) || 0),
    taxas_credito: taxasCredito,
    max_parcelas: maxP,
    taxa_debito_outras: numeracaoOpcional(formData.get('taxa_debito_outras')),
    taxas_credito_outras: temOutrasCredito ? taxasCreditoOutras : null,
    taxa_pix: numeracaoOpcional(formData.get('taxa_pix')),
  }
}

export async function criarMaquina(formData: FormData) {
  await requirePermissao('usuarios')
  const supabase = await createServiceClient()
  const dados = campos(formData)
  if (!dados.nome) redirect(`/painel/maquinas-cartao?erro=${encodeURIComponent('Nome não pode ficar vazio.')}`)
  const { error } = await supabase.from('maquinas_cartao').insert({ ...dados, ativo: true })
  if (error) redirect(`/painel/maquinas-cartao?erro=${encodeURIComponent(error.message)}`)
  revalidatePath('/painel/maquinas-cartao')
  revalidatePath('/painel/pdv')
  redirect('/painel/maquinas-cartao')
}

export async function editarMaquina(id: string, formData: FormData) {
  await requirePermissao('usuarios')
  const supabase = await createServiceClient()
  const dados = campos(formData)
  if (!dados.nome) redirect(`/painel/maquinas-cartao?editar=${id}&erro=${encodeURIComponent('Nome não pode ficar vazio.')}`)
  const { error } = await supabase.from('maquinas_cartao')
    .update({ ...dados, ativo: formData.get('ativo') === 'true' })
    .eq('id', id)
  if (error) redirect(`/painel/maquinas-cartao?editar=${id}&erro=${encodeURIComponent(error.message)}`)
  revalidatePath('/painel/maquinas-cartao')
  revalidatePath('/painel/pdv')
  redirect('/painel/maquinas-cartao')
}

export async function deletarMaquina(id: string) {
  await requirePermissao('usuarios')
  const supabase = await createServiceClient()
  // não deixa apagar máquina usada por uma forma de pagamento (deixaria a forma órfã)
  const { count } = await supabase.from('formas_pagamento').select('id', { count: 'exact', head: true }).eq('maquina_id', id)
  if ((count ?? 0) > 0) {
    redirect(`/painel/maquinas-cartao?erro=${encodeURIComponent('Esta máquina está em uso por uma forma de pagamento. Troque a máquina da forma ou inative aqui.')}`)
  }
  const { error } = await supabase.from('maquinas_cartao').delete().eq('id', id)
  if (error) redirect(`/painel/maquinas-cartao?erro=${encodeURIComponent(error.message)}`)
  revalidatePath('/painel/maquinas-cartao')
  revalidatePath('/painel/pdv')
}

export async function inativarMaquina(id: string) {
  await requirePermissao('usuarios')
  const supabase = await createServiceClient()
  await supabase.from('maquinas_cartao').update({ ativo: false }).eq('id', id)
  revalidatePath('/painel/maquinas-cartao')
  revalidatePath('/painel/pdv')
}

export async function reativarMaquina(id: string) {
  await requirePermissao('usuarios')
  const supabase = await createServiceClient()
  await supabase.from('maquinas_cartao').update({ ativo: true }).eq('id', id)
  revalidatePath('/painel/maquinas-cartao')
  revalidatePath('/painel/pdv')
}
