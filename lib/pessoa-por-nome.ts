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
 * Qual cadastro escolher quando o mesmo nome tem mais de uma ficha.
 *
 * Duas fichas com o mesmo nome é raro (3 casos na base em 19/12/2026): sobrou uma cópia
 * velha e inativa do cadastro. Antes isso devolvia null sempre e o financeiro recusava
 * ("Fornecedor não tem cadastro") — foi o que travou o pagamento do INOVA, que tem uma
 * cópia inativa ("inova", tipo ambos). A regra agora: um só ativo manda; com dois ativos
 * (ambíguo de verdade) continua null, que é melhor do que ligar na pessoa errada.
 */
export function escolherPessoaPorNome(linhas: { id: string; ativo?: boolean | null }[]): string | null {
  if (linhas.length === 0) return null
  if (linhas.length === 1) return linhas[0].id
  const ativas = linhas.filter((l) => l.ativo !== false)
  return ativas.length === 1 ? ativas[0].id : null
}

/**
 * Acha o cadastro de `pessoas` por nome, ignorando maiúscula e acento.
 *
 * Lançamento a pagar/receber guarda o nome como TEXTO e, quando nasce sem `pessoa_id`,
 * fica sem ligação com a ficha: a dívida não aparece na tela da pessoa, o filtro do
 * Financeiro pode não achar, e o abatimento (que casa pelo cadastro) não enxerga.
 *
 * Devolve null quando não existe cadastro ou quando existe mais de um ATIVO com o mesmo
 * nome — nesse caso é melhor ficar sem vínculo do que ligar na pessoa errada.
 */
export async function pessoaIdPorNome(supabase: SB, nome: string | null | undefined): Promise<string | null> {
  const alvo = (nome ?? '').trim()
  if (!alvo) return null
  const chave = chaveNome(alvo)
  if (!chave) return null

  const { data } = await supabase.from('pessoas').select('id, ativo').eq('nome_norm', chave).limit(10)
  const achado = escolherPessoaPorNome((data ?? []) as { id: string; ativo?: boolean | null }[])
  if (achado) return achado
  if ((data ?? []).length > 0) return null

  // Rede de segurança: cadastro antigo com espaço duplo ou sobrando não casa com a
  // chave acima. Tenta a versão com espaços normalizados antes de desistir.
  const alternativa = chave.replace(/\s+/g, ' ').trim()
  if (alternativa === chave) return null
  const { data: alt } = await supabase.from('pessoas').select('id, ativo').eq('nome_norm', alternativa).limit(10)
  return escolherPessoaPorNome((alt ?? []) as { id: string; ativo?: boolean | null }[])
}

/** Só para teste: diz se dois nomes apontam para a mesma pessoa pela regra acima. */
export function mesmoNome(a: string | null | undefined, b: string | null | undefined): boolean {
  const ca = chaveNome(a).trim()
  return ca.length > 0 && ca === chaveNome(b).trim()
}
