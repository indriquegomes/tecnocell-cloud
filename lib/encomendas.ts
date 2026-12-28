import type { createServiceClient } from '@/lib/supabase/server'
import { formatBRL } from '@/lib/utils'

type SB = Awaited<ReturnType<typeof createServiceClient>>

// Ciclo de vida da encomenda (regra do dono, 27/12/2026):
//   aberta     → a comprar no fornecedor. Não mexer.
//   comprada   → comprada, aguardando chegar.
//   aprovada   → CHEGOU. Fica 1 mês no sistema depois de concluída, para a loja ter
//                ciência de que o item chegou; depois disso pode ser arquivada.
//   entregue   → o cliente levou (a venda saiu no PDV).
//   cancelada  → não veio do fornecedor / cliente desistiu. O cliente é avisado e escolhe
//                esperar a próxima data ou receber o sinal. Só depois disso sai das telas.
//   arquivada  → saiu das telas. NÃO apaga: o registro fica para consulta.
export const STATUS_ABERTA = 'aberta'
export const STATUS_COMPRADA = 'comprada'
export const STATUS_CHEGOU = 'aprovada'
export const STATUS_ENTREGUE = 'entregue'
export const STATUS_CANCELADA = 'cancelada'
export const STATUS_ARQUIVADA = 'arquivada'

export const STATUS_LABEL: Record<string, string> = {
  aberta: 'Aberta',
  comprada: 'Comprada (aguardando)',
  aprovada: 'Chegou',
  entregue: 'Entregue',
  cancelada: 'Cancelada',
  arquivada: 'Arquivada',
}

export const STATUS_CLS: Record<string, string> = {
  aberta: 'bg-amber-50 text-amber-700',
  comprada: 'bg-blue-50 text-blue-700',
  aprovada: 'bg-emerald-50 text-emerald-700',
  entregue: 'bg-emerald-100 text-emerald-800',
  cancelada: 'bg-gray-100 text-gray-500',
  arquivada: 'bg-gray-100 text-gray-400',
}

/** Dias que a encomenda entregue/chegada fica no sistema antes de poder sair das telas. */
export const DIAS_CARENCIA = 30

/** Destinos possíveis do sinal quando a encomenda morre. Devolver em ESPÉCIE nunca:
 *  dinheiro na mão quebra o caixa do dia — devolver é por PIX ou vira crédito. */
export type SinalDestino = 'devolver_pix' | 'credito' | 'esperar' | 'sem_sinal'

export const SINAL_DESTINO_LABEL: Record<SinalDestino, string> = {
  devolver_pix: 'Devolver em PIX',
  credito: 'Deixar como crédito na loja',
  esperar: 'Cliente vai esperar a próxima data',
  sem_sinal: 'Não houve sinal',
}

export function sinalDestinoValido(v: unknown): v is SinalDestino {
  return v === 'devolver_pix' || v === 'credito' || v === 'esperar' || v === 'sem_sinal'
}

/** A encomenda saiu do fluxo (não aparece mais em lista nenhuma)? */
export function estaArquivada(status: string | null | undefined, arquivadaEm?: string | null): boolean {
  return status === STATUS_ARQUIVADA || !!arquivadaEm
}

/** Ainda ocupa a tela de quem vende: chegou e o cliente não levou. */
export const PENDENTE_DE_ENTREGA = [STATUS_CHEGOU]

/**
 * Quando a encomenda pode sair das telas: depois da carência contada da conclusão
 * (entrega) ou da chegada, o que tiver acontecido por último.
 */
export function diasParaArquivar(e: { status?: string | null; chegou_em?: string | null; entregue_em?: string | null }, hoje: string): number | null {
  const base = e.entregue_em ?? e.chegou_em
  if (!base) return null
  const d0 = base.slice(0, 10)
  const dias = Math.round((Date.parse(hoje + 'T00:00:00Z') - Date.parse(d0 + 'T00:00:00Z')) / 86400000)
  return DIAS_CARENCIA - dias
}

/**
 * Texto que vai para o cliente quando o item não veio do fornecedor.
 * Datas de encomenda NÃO são fixas, então o texto não promete dia: promete avisar.
 */
export function textoAvisoCancelamento(e: { pessoa_nome: string; item_nome: string; sinal?: number | null }): string {
  const nome = e.pessoa_nome.split(' ')[0]
  const sinal = Number(e.sinal ?? 0)
  const base = `${nome}, sobre a sua encomenda do item ${e.item_nome}: o fornecedor não tinha essa peça nesta data.`
  if (sinal > 0) {
    return `${base} A próxima encomenda não tem data fixa, então eu te aviso assim que abrir. `
      + `Você prefere esperar até a próxima data ou receber de volta o sinal de ${formatBRL(sinal)}? `
      + `(O sinal, quando devolvido, é por PIX ou fica como crédito na loja.)`
  }
  return `${base} A próxima encomenda não tem data fixa, então eu te aviso assim que abrir. Você quer esperar até lá?`
}

// ── Ganchos automáticos ────────────────────────────────────────────────────

/**
 * A nota de entrada recebeu itens: a encomenda daquele produto CHEGOU.
 * Marca `aprovada` + `chegou_em` e libera o aviso na tela dos vendedores.
 * Casa pelo `produto_id` da encomenda — peça sem cadastro (temporário) continua manual.
 */
export async function marcarChegadasDaNota(supabase: SB, notaId: string): Promise<number> {
  const { data: itens } = await supabase.from('itens_nota_entrada').select('produto_id').eq('nota_id', notaId)
  const produtoIds = [...new Set((itens ?? []).map((i) => i.produto_id).filter(Boolean))] as string[]
  if (produtoIds.length === 0) return 0
  const { data: encs } = await supabase
    .from('encomendas')
    .select('id')
    .in('produto_id', produtoIds)
    .in('status', [STATUS_ABERTA, STATUS_COMPRADA])
  const ids = (encs ?? []).map((e) => e.id as string)
  if (ids.length === 0) return 0
  await supabase.from('encomendas').update({ status: STATUS_CHEGOU, chegou_em: new Date().toISOString() }).in('id', ids)
  return ids.length
}

/**
 * A venda saiu: se era encomenda do mesmo cliente e do mesmo produto que já chegou,
 * marca como entregue. Sem isso a encomenda ficava "chegou" para sempre e o aviso do
 * vendedor nunca saía da tela.
 */
export async function marcarEntreguePelaVenda(
  supabase: SB,
  venda: { pessoa_id: string | null; produto_ids: string[] },
): Promise<number> {
  if (!venda.pessoa_id || venda.produto_ids.length === 0) return 0
  const { data: encs } = await supabase
    .from('encomendas')
    .select('id')
    .eq('pessoa_id', venda.pessoa_id)
    .in('produto_id', venda.produto_ids)
    .eq('status', STATUS_CHEGOU)
  const ids = (encs ?? []).map((e) => e.id as string)
  if (ids.length === 0) return 0
  await supabase.from('encomendas').update({ status: STATUS_ENTREGUE, entregue_em: new Date().toISOString() }).in('id', ids)
  return ids.length
}

/**
 * Arruma a casa: encomenda concluída (entregue ou chegou) há mais de DIAS_CARENCIA e
 * ainda sem destino do sinal sai das telas. Devolver sinal pendente NÃO é arquivado —
 * dinheiro devido ao cliente continua aparecendo.
 */
export async function arquivarVencidas(supabase: SB, hoje: string): Promise<number> {
  const limite = new Date(Date.parse(hoje + 'T00:00:00Z') - DIAS_CARENCIA * 86400000).toISOString().slice(0, 10)
  const { data } = await supabase
    .from('encomendas')
    .select('id, status, sinal, sinal_destino, chegou_em, entregue_em, arquivada_em')
    .in('status', [STATUS_ENTREGUE, STATUS_CHEGOU])
  const ids = (data ?? []).filter((e) => {
    if (estaArquivada(e.status, e.arquivada_em)) return false
    if (Number(e.sinal ?? 0) > 0 && !e.sinal_destino) return false // sinal sem destino: fica na tela
    return diasParaArquivar(e, hoje) !== null && (diasParaArquivar(e, hoje) as number) <= 0 && (e.entregue_em ?? e.chegou_em ?? '').slice(0, 10) <= limite
  }).map((e) => e.id as string)
  if (ids.length === 0) return 0
  await supabase.from('encomendas').update({ status: STATUS_ARQUIVADA, arquivada_em: new Date().toISOString() }).in('id', ids)
  return ids.length
}
