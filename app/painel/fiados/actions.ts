'use server'

import { createServiceClient, requirePermissao, requirePermissaoAny } from '@/lib/supabase/server'
import { chaveDeFornecedor } from '@/lib/chave-conta'
import { logAtividade } from '@/lib/log-atividade'
import { revalidatePath } from 'next/cache'

// Edita a chave Pix da conta direto da tela de Fiados, sem ir nas Contas.
// Só mexe em chave_pix e titular — o resto da conta fica intocado.
//
// Exige a permissão própria `chave_pix` (a mesma da tela Contas) e passa pela MESMA
// porteira de chave de fornecedor. Antes bastava Financeiro ou Fiados, e a porteira não
// rodava aqui: era a porta sem trava por onde a chave do fornecedor entrava na conta da
// loja sem ninguém ver.
export async function atualizarChavePix(contaId: string, chave: string, titular: string) {
  const usuario = await requirePermissao('chave_pix')
  const supabase = await createServiceClient()
  const nova = chave.trim() || null
  const erroChave = await chaveDeFornecedor(supabase, nova)
  if (erroChave) return { erro: erroChave }
  const { data: antes } = await supabase.from('contas').select('nome, chave_pix, titular').eq('id', contaId).maybeSingle()
  const { error } = await supabase.from('contas')
    .update({ chave_pix: nova, titular: titular.trim() || null })
    .eq('id', contaId)
  if (error) return { erro: error.message }
  await logAtividade('conta.chave_pix', {
    conta_id: contaId,
    conta: antes?.nome ?? null,
    de: antes?.chave_pix ?? null,
    para: nova,
    titular_de: antes?.titular ?? null,
    titular_para: titular.trim() || null,
    origem: 'fiados',
  }, usuario, '/painel/fiados')
  revalidatePath('/painel/fiados')
  revalidatePath('/painel/contas')
  return { ok: true as const }
}

// Nota de cobrança rápida do cliente (ex.: "é devolução, não cobrar").
// Some sozinha quando o cliente zera a dívida (trigger limpar_obs_cobranca).
export async function salvarObsCobranca(pessoaId: string, nota: string) {
  await requirePermissaoAny(['financeiro', 'fiados'])
  const supabase = await createServiceClient()
  const { error } = await supabase.from('pessoas')
    .update({ obs_cobranca: nota.trim() || null })
    .eq('id', pessoaId)
  if (error) return { erro: error.message }
  revalidatePath('/painel/fiados')
  return { ok: true as const }
}
