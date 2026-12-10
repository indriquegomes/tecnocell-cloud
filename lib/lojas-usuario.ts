import { createServiceClient, requireAuth } from '@/lib/supabase/server'
import { cookies } from 'next/headers'

// Lojas que o usuário logado PODE ver. Master (ou sem restrição) = todas, MAS a
// tela NUNCA mistura: uma única loja ATIVA (cookie `tc_loja_ativa`) rege o filtro.
// Atendente restrita = só as de `lojas_permitidas` do perfil. Usado pra filtrar
// vendas/pedidos/fiados por loja e mostrar a loja ativa no seletor do topo.
// Nunca lança: se falhar (ou não achar loja), cai em "vê todas" (fail-open, como antes).
export async function lojasDoUsuario(): Promise<{
  todasLojas: { id: string; nome: string }[]
  operaveis: { id: string; nome: string }[]   // lojas que o usuário pode OPERAR (master=todas)
  permitidas: { id: string; nome: string }[]  // 1 única loja ATIVA — o que a tela filtra
  ativa: { id: string; nome: string } | null
  todas: boolean                               // true = sem loja ativa → mostra tudo (fail-open)
}> {
  const supabase = await createServiceClient()
  const { data } = await supabase.from('lojas').select('id, nome').order('nome')
  const todasLojas = (data ?? []) as { id: string; nome: string }[]
  const user = await requireAuth().catch(() => null)
  if (!user) return { todasLojas, operaveis: todasLojas, permitidas: todasLojas, ativa: null, todas: true }

  const { data: perfil } = await supabase
    .from('perfis').select('is_master, lojas_permitidas').eq('id', user.id).maybeSingle()
  const ids = (perfil?.lojas_permitidas ?? []) as string[]
  const isMaster = !!perfil?.is_master
  const operaveis = isMaster || ids.length === 0
    ? todasLojas
    : todasLojas.filter((l) => ids.includes(l.id))

  const ck = (await cookies()).get('tc_loja_ativa')?.value
  const ativa = operaveis.find((l) => l.id === ck) ?? operaveis[0] ?? null
  if (!ativa) return { todasLojas, operaveis, permitidas: operaveis, ativa: null, todas: true }
  return { todasLojas, operaveis, permitidas: [ativa], ativa, todas: false }
}

// Ids dos depósitos da loja ATIVA (cada loja tem LOJA + ESTOQUE). Usado pra filtrar
// estoque/notas de entrada por loja. Vazio = sem loja ativa (não filtra).
export async function depositosDaLojaAtiva(): Promise<string[]> {
  const { ativa } = await lojasDoUsuario().catch(() => ({ ativa: null }))
  if (!ativa?.id) return []
  const supabase = await createServiceClient()
  const { data } = await supabase.from('depositos').select('id').eq('loja_id', ativa.id)
  return (data ?? []).map((d) => d.id as string)
}

/**
 * Loja ATIVA da sessão, já VALIDADA contra as lojas que o usuário pode operar.
 *
 * Serve para server action de escrita de estoque/caixa provar em qual loja está
 * operando. Usa `lojasDoUsuario()` de propósito, e não o cookie cru: o cookie é
 * gravado pelo seletor e qualquer POST em /api/trocar-loja pode forjar o valor — com
 * ele cru, um atendente restrito a Teresópolis "viraria" Petrópolis e furaria todas as
 * travas de loja. Aqui o cookie só vale se a loja estiver entre as operáveis do perfil.
 *
 * Devolve null quando não dá para provar a loja (sem sessão/loja): nesse caso a action
 * NÃO trava — travar sem prova bloquearia operação boa. Quem garante a loja na tela é
 * a montagem da página, que só oferece a loja ativa.
 */
export async function lojaAtivaDoCookie(): Promise<string | null> {
  try {
    const { operaveis } = await lojasDoUsuario()
    const ids = new Set(operaveis.map((l) => l.id))
    // 1) o que o seletor do topo gravou (cookie), desde que seja loja do usuário
    let ck: string | null = null
    try { ck = (await cookies()).get('tc_loja_ativa')?.value || null } catch { ck = null }
    if (ck && ids.has(ck)) return ck
    // 2) sem cookie (login novo, navegador limpo): a loja padrão do perfil manda.
    //    `perfis.pdv_loja_id` é a loja que a pessoa abre no PDV; usá-la aqui evita cair
    //    na "primeira loja em ordem alfabética", que para o master é Petrópolis.
    const user = await requireAuth().catch(() => null)
    if (!user) return null
    const supabase = await createServiceClient()
    const { data: perfil } = await supabase.from('perfis').select('pdv_loja_id').eq('id', user.id).maybeSingle()
    const padrao = (perfil as { pdv_loja_id?: string | null } | null)?.pdv_loja_id ?? null
    if (padrao && ids.has(padrao)) return padrao
    return null
  } catch { return null }
}
