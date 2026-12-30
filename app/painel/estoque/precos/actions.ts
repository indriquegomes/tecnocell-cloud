'use server'

import { createServiceClient, requirePermissao, requirePermissaoAny, permissoesEfetivas, podeAcao } from '@/lib/supabase/server'
import { MOTIVOS_ESCADA, problemasDaEscada, problemasTexto } from '@/lib/escada-preco'
import { registrarLiberacaoDaEscada } from '@/lib/escada-preco-trava'
import { salvarPrecosTabela } from '@/lib/precos-tabela'
import { logAtividade } from '@/lib/log-atividade'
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
  // volta pro mesmo recorte em que a pessoa estava (busca, categoria, página)
  const pedido = String(formData.get('voltar') ?? '')
  const voltar = pedido.startsWith('/painel/estoque/precos')
    ? pedido
    : '/painel/estoque/precos' + (pagina && pagina !== '1' ? `?pagina=${encodeURIComponent(pagina)}` : '')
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

// EDIÇÃO RÁPIDA DO PREÇO na própria lista da escada: quem tem a permissão de
// produtos (o dono e a estoquista) corrige custo, tabela 1, tabela 2 e varejo sem
// sair da tela, e a peça sai da lista na hora.
//
// Aqui NÃO se pede a senha de liberação (decisão do dono, 30/12): esta tela é a
// própria fila de correção, e a senha existe para barrar preço fora da escada nas
// OUTRAS telas (cadastro de produto, edição de produto e tabela de preço).
// Em troca, a regra da escada continua de pé para quem não é o dono: se o preço
// novo deixar a escada quebrada, NÃO salva e a linha volta com o motivo. Quem pode
// salvar preço fora da escada é o dono — e aí fica o rastro "liberado pelo dono".
export async function salvarPrecosDoProduto(formData: FormData) {
  const usuario = await requirePermissaoAny(['produtos', 'estoque'])
  const { isMaster } = await permissoesEfetivas(usuario.id)
  const supabase = await createServiceClient()

  const produtoId = String(formData.get('produto_id') ?? '').trim()
  const pagina = String(formData.get('pagina') ?? '').trim()
  // `voltar` só aceita o caminho desta tela (nada de redirecionar para fora)
  const pedido = String(formData.get('voltar') ?? '')
  const base = pedido.startsWith('/painel/estoque/precos') ? pedido.split('?')[0] : '/painel/estoque/precos'
  const qs = new URLSearchParams(pedido.includes('?') ? pedido.slice(pedido.indexOf('?') + 1) : '')
  if (pagina && pagina !== '1') qs.set('pagina', pagina)
  const montar = (extra: Record<string, string> = {}) => {
    const p = new URLSearchParams(qs)
    for (const [k, v] of Object.entries(extra)) { if (v) p.set(k, v); else p.delete(k) }
    const s = p.toString()
    return base + (s ? `?${s}` : '')
  }

  if (!produtoId) redirect(montar())

  const num = (campo: string) => Math.max(0, Number(String(formData.get(campo) ?? '').replace(',', '.')) || 0)
  const atacado1 = num('preco_atacado1')
  const atacado2 = num('preco_atacado2')
  const varejo = num('preco_varejo')
  const custoInformado = num('preco_custo')

  const { data: antes } = await supabase.from('produtos').select('preco_custo, preco').eq('id', produtoId).maybeSingle()
  const custoAntes = Number((antes as { preco_custo?: number } | null)?.preco_custo ?? 0)

  // custo só muda para quem tem a permissão de mexer em custo
  const podeCusto = await podeAcao('produto_custo')
  const custo = podeCusto && custoInformado > 0 ? custoInformado : custoAntes

  // A escada continua sendo a régua para quem não é o dono: preço que deixa a
  // escada quebrada NÃO salva aqui — a linha volta com o motivo e ela corrige.
  const problemas = problemasDaEscada({ custo, atacado1, atacado2, varejo })
  if (!isMaster && problemas.length > 0) {
    redirect(montar({ pendente: produtoId, msg: `${problemasTexto(problemas)} Corrija o valor para a escada ficar em ordem.` }))
  }

  const agora = new Date().toISOString()
  const { error } = await supabase.from('produtos').update({
    preco: varejo,                                  // preço de balcão = varejo (regra do cadastro)
    ...(podeCusto && custo !== custoAntes ? { preco_custo: custo } : {}),
    updated_at: agora,
  }).eq('id', produtoId)
  if (error) redirect(montar({ pendente: produtoId, msg: 'Não foi possível salvar o preço: ' + error.message }))

  await salvarPrecosTabela(supabase, produtoId, { atacado1, atacado2, varejo })

  if (podeCusto && Math.abs(custo - custoAntes) > 0.001) {
    await logAtividade('produto.custo_ajustado', {
      produto_id: produtoId, de: custoAntes, para: custo, origem: 'escada de preço',
    }, usuario)
  }
  // O dono salvou fora da escada (preço de promoção, de queima, ou decisão dele):
  // fica o rastro "liberado pelo dono" e a peça sai do aviso — sem isso ela voltaria.
  if (isMaster && problemas.length > 0) {
    await registrarLiberacaoDaEscada(supabase, produtoId, usuario)
    await logAtividade('preco.escada_fora_do_dono', { produto_id: produtoId, problemas: problemas.map((p) => p.chave) }, usuario)
  }

  revalidatePath('/painel/estoque/precos')
  revalidatePath('/painel/produtos')
  revalidatePath('/painel')
  redirect(montar())
}
