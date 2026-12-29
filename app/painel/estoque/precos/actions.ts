'use server'

import { createServiceClient, requirePermissao } from '@/lib/supabase/server'
import { MOTIVOS_ESCADA } from '@/lib/escada-preco'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'

// A estoquista (ou quem tem 'produtos') explica por que a peça está com a escada
// de preço quebrada. Escolhe uma das razões aceitas pelo dono e escreve a
// observação — sem observação não vale, é só isso que tira a peça do aviso.
//
// A explicação é gravada com os preços DAQUELE momento (custo, tabela 1, tabela 2
// e varejo): quando o preço é corrigido a explicação vence sozinha, e a peça só
// volta ao aviso se a escada continuar quebrada com os preços novos.
export async function explicarPreco(formData: FormData) {
  const usuario = await requirePermissao('produtos')
  const supabase = await createServiceClient()

  const produtoId = String(formData.get('produto_id') ?? '').trim()
  const motivo = String(formData.get('motivo') ?? '').trim()
  const obs = String(formData.get('obs') ?? '').trim()
  const pagina = String(formData.get('pagina') ?? '').trim()
  const voltar = '/painel/estoque/precos' + (pagina && pagina !== '1' ? `?pagina=${encodeURIComponent(pagina)}` : '')
  const erro = (m: string) => redirect(`${voltar}${voltar.includes('?') ? '&' : '?'}erro=${encodeURIComponent(m)}`)

  if (!produtoId) erro('Peça não identificada.')
  if (!MOTIVOS_ESCADA.some((m) => m.id === motivo)) {
    erro('Escolha o motivo: promoção, queima de estoque, venda casada, desconto para cliente ou os 40% da tela sem garantia.')
  }
  if (obs.length < 5) erro('Escreva a explicação (mínimo 5 letras). Explicação em branco não tira a peça da lista.')

  const { data: degraus, error: erroDegraus } = await supabase
    .from('v_produto_precos_escada')
    .select('custo, atacado1, atacado2, varejo')
    .eq('produto_id', produtoId)
    .maybeSingle()
  if (erroDegraus) erro('Não deu pra ler os preços da peça: ' + erroDegraus.message)
  if (!degraus) erro('Peça não encontrada no catálogo ativo.')

  const { data: perfil } = await supabase.from('perfis').select('nome').eq('id', usuario.id).maybeSingle()

  const { error } = await supabase.from('precos_explicacoes').insert({
    produto_id: produtoId,
    motivo,
    obs,
    custo: (degraus as { custo?: number | null }).custo ?? null,
    atacado1: (degraus as { atacado1?: number | null }).atacado1 ?? null,
    atacado2: (degraus as { atacado2?: number | null }).atacado2 ?? null,
    varejo: (degraus as { varejo?: number | null }).varejo ?? null,
    criado_por: usuario.id,
    criado_por_nome: (perfil as { nome?: string } | null)?.nome ?? usuario.email ?? null,
  })
  if (error) erro('Não foi possível salvar a explicação: ' + error.message)

  revalidatePath('/painel/estoque/precos')
  revalidatePath('/painel')
  redirect(voltar)
}
