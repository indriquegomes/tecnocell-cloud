// Porteira da chave PIX da CONTA da loja: chave de fornecedor não entra ali.
//
// A mesma chave PIX viveu em três lugares e em três formatos ao mesmo tempo — na
// conta da loja, na chave do fornecedor e na chave digitada sem pontuação
// (`67262680000192` contra `67.262.680/0001-92`). Foi assim que o CNPJ de um
// fornecedor virou a chave da conta de uma loja e o PIX do cliente foi parar na
// empresa errada. Por isso a comparação aqui normaliza antes: só letras e dígitos,
// minúsculo. Sem isso, pontuação diferente passa como chave diferente.
//
// A chave do fornecedor mora no cadastro dele (pessoa_chaves_pix ou
// pessoas.chave_pix) e é escolhida no "PIX do dia" — que é o lugar certo para
// mandar o cliente pagar o fornecedor. O CNPJ da própria loja continua liberado na
// conta: é o que a conta da loja usa.
import type { createServiceClient } from '@/lib/supabase/server'

export function normalizaChave(chave: string | null | undefined): string {
  return String(chave ?? '').trim().toLowerCase().replace(/[^a-z0-9]/g, '')
}

export type ChaveCadastrada = { chave: string | null; nome: string }

// Devolve o nome do fornecedor dono da chave, ou null quando a chave pode ir para
// uma conta da loja (inclusive quando não bate com chave nenhuma do cadastro).
export function fornecedorDonoDaChave(
  chave: string | null | undefined,
  chavesDeFornecedor: ChaveCadastrada[] | null | undefined,
  cnpjsDaLoja: (string | null | undefined)[] | null | undefined,
): string | null {
  const alvo = normalizaChave(chave)
  if (!alvo) return null
  for (const cnpj of cnpjsDaLoja ?? []) {
    if (normalizaChave(cnpj) === alvo) return null
  }
  for (const k of chavesDeFornecedor ?? []) {
    if (normalizaChave(k.chave) === alvo) return k.nome
  }
  return null
}

export function erroChaveDeFornecedor(chave: string, nomeDoFornecedor: string): string {
  return `A chave ${chave} é do fornecedor ${nomeDoFornecedor}. Chave de fornecedor não vai na conta da loja: ` +
    `para o cliente pagar essa chave, escolha o fornecedor no quadro "PIX do dia" da tela Contas. ` +
    `Se a chave mudou, corrija no cadastro do fornecedor.`
}

// Lê o cadastro e devolve a mensagem de erro quando a chave pertence a um fornecedor
// ATIVO, ou null quando pode ir para uma conta da loja. Vive aqui para as duas portas que
// gravam a chave da conta (tela Contas e tela Fiados) usarem a MESMA régua: uma cópia só
// numa delas deixou a chave do fornecedor entrar pela outra.
//
// Só olha chave ATIVA do fornecedor: chave desligada é justamente a que foi movida para
// uma conta (é o caso da chave da STOR ONE, onde a loja recebe de cliente).
export async function chaveDeFornecedor(
  supabase: Awaited<ReturnType<typeof createServiceClient>>,
  chave: string | null,
): Promise<string | null> {
  if (!chave) return null
  const [{ data: chaves }, { data: pessoas }, { data: lojas }] = await Promise.all([
    supabase.from('pessoa_chaves_pix')
      .select('chave, pessoas(nome, tipo)')
      .eq('ativo', true)
      .not('chave', 'is', null),
    supabase.from('pessoas')
      .select('nome, chave_pix')
      .not('chave_pix', 'is', null)
      .in('tipo', ['fornecedor', 'ambos']),
    supabase.from('lojas').select('cnpj'),
  ])
  const cadastradas: ChaveCadastrada[] = []
  for (const k of (chaves ?? []) as { chave: string | null; pessoas: { nome: string; tipo: string } | { nome: string; tipo: string }[] | null }[]) {
    const p = Array.isArray(k.pessoas) ? k.pessoas[0] : k.pessoas
    if (!p) continue
    if (p.tipo !== 'fornecedor' && p.tipo !== 'ambos') continue
    cadastradas.push({ chave: k.chave, nome: p.nome })
  }
  for (const p of (pessoas ?? []) as { nome: string; chave_pix: string | null }[]) {
    cadastradas.push({ chave: p.chave_pix, nome: p.nome })
  }
  const dono = fornecedorDonoDaChave(chave, cadastradas, (lojas ?? []).map((l) => (l as { cnpj: string | null }).cnpj))
  return dono ? erroChaveDeFornecedor(chave, dono) : null
}
