import type { createServiceClient } from '@/lib/supabase/server'

type SB = Awaited<ReturnType<typeof createServiceClient>>

/**
 * Chave de comparação de nome de pessoa: minúscula e sem acento — exatamente o que
 * o banco grava em `pessoas.nome_norm` (trigger `pessoas_set_nome_norm` faz
 * `lower(unaccent(nome))`). Manter os dois iguais é o que faz a busca cair na coluna
 * indexada em vez de varrer a tabela.
 *
 * Existe por causa de um caso real (27/11/2026): o pagamento de mercadoria da H2O foi
 * digitado como "h2o" e a busca era EXATA, então não achou a ficha "H2O" — o valor não
 * abateu a nota e virou crédito solto (R$ 609,60 de dinheiro fantasma). Nome de gente e
 * de empresa não se diferencia por maiúscula.
 */
export function chaveNome(nome: string | null | undefined): string {
  return String(nome ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

/**
 * Acha o cadastro de `pessoas` por nome, ignorando maiúscula e acento.
 *
 * Lançamento a pagar/receber guarda o nome como TEXTO e, quando nasce sem `pessoa_id`,
 * fica sem ligação com a ficha: a dívida não aparece na tela da pessoa, o filtro do
 * Financeiro pode não achar, e o abatimento (que casa pelo cadastro) não enxerga.
 *
 * Devolve null quando não existe cadastro ou quando existe mais de um com o mesmo nome —
 * nesse caso é melhor ficar sem vínculo do que ligar na pessoa errada.
 */
export async function pessoaIdPorNome(supabase: SB, nome: string | null | undefined): Promise<string | null> {
  const alvo = (nome ?? '').trim()
  if (!alvo) return null
  const chave = chaveNome(alvo)
  if (!chave) return null

  const { data } = await supabase.from('pessoas').select('id').eq('nome_norm', chave).limit(2)
  if ((data ?? []).length === 1) return data![0].id as string
  if ((data ?? []).length > 1) return null

  // Rede de segurança: cadastro antigo com espaço duplo ou sobrando não casa com a
  // chave acima. Tenta a versão com espaços normalizados antes de desistir.
  const alternativa = chave.replace(/\s+/g, ' ').trim()
  if (alternativa === chave) return null
  const { data: alt } = await supabase.from('pessoas').select('id').eq('nome_norm', alternativa).limit(2)
  return (alt ?? []).length === 1 ? (alt![0].id as string) : null
}

/** Só para teste: diz se dois nomes apontam para a mesma pessoa pela regra acima. */
export function mesmoNome(a: string | null | undefined, b: string | null | undefined): boolean {
  const ca = chaveNome(a).trim()
  return ca.length > 0 && ca === chaveNome(b).trim()
}
