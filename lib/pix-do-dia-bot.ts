// "PIX do dia" do bot de WhatsApp — a chave que o cliente recebe muda conforme o
// compromisso da loja (conta da loja, fornecedor como a H2O, etc.).
//
// Mora em `configuracoes` (chave `pix_do_dia:<loja_id>`), que já existe: trocar o
// destino não exige migration nem deploy de banco — é a mesma tabela que guarda os
// horários de entrega e o resto das configurações.
//
// O que fica gravado é a REFERÊNCIA (conta ou chave do cadastro) e uma cópia do que
// estava valendo no momento da escolha. A chave em si é lida do cadastro na hora de
// responder: corrigir a chave no cadastro vale sem ninguém reescolher o destino.
import type { createServiceClient } from '@/lib/supabase/server'
import { fetchAll } from '@/lib/paginar'

type SB = Awaited<ReturnType<typeof createServiceClient>>

export type OpcaoPix = {
  id: string // "conta:<uuid>" | "chave:<uuid>"
  rotulo: string
  chave: string
  titular: string | null
  origem: 'conta' | 'fornecedor'
}

export type PixDoDia = {
  opcao_id: string
  rotulo: string
  chave: string | null
  titular: string | null
  atualizado_em: string | null
  atualizado_por: string | null
}

export const chaveConfig = (lojaId: string) => `pix_do_dia:${lojaId}`

// Opções que podem receber o PIX de uma loja: as contas da loja que têm chave e as
// chaves de fornecedor cadastradas (é por elas que o fechamento do caixa abate a
// dívida automaticamente). Conta sem chave não entra: não tem para onde o cliente
// pagar. Uma consulta de contas e uma de chaves para TODAS as lojas.
export async function opcoesPixDoDia(
  supabase: SB,
  lojaIds: string[],
): Promise<Record<string, OpcaoPix[]>> {
  const resultado: Record<string, OpcaoPix[]> = {}
  for (const lojaId of lojaIds) resultado[lojaId] = []
  if (lojaIds.length === 0) return resultado

  const [contas, chaves, pessoasComChave] = await Promise.all([
    fetchAll<{ id: string; nome: string; chave_pix: string | null; titular: string | null; ativa: boolean | null; loja_id: string | null }>(
      (from, to) => supabase.from('contas')
        .select('id, nome, chave_pix, titular, ativa, loja_id')
        .in('loja_id', lojaIds)
        .not('chave_pix', 'is', null)
        .order('id')
        .range(from, to),
    ),
    fetchAll<{ id: string; chave: string | null; favorecido: string | null; banco: string | null; pessoas: { nome: string; tipo: string } | { nome: string; tipo: string }[] | null }>(
      (from, to) => supabase.from('pessoa_chaves_pix')
        .select('id, chave, favorecido, banco, pessoas(nome, tipo)')
        .eq('ativo', true)
        .not('chave', 'is', null)
        .order('id')
        .range(from, to),
    ),
    // Chave guardada no próprio cadastro (pessoas.chave_pix): é a que o botão
    // "PIX do dia para esta conta" usa quando o fornecedor não tem chave em
    // pessoa_chaves_pix. Sem listar aqui, a tela de Contas não mostrava a escolha.
    fetchAll<{ id: string; nome: string; chave_pix: string | null; tipo: string | null }>(
      (from, to) => supabase.from('pessoas')
        .select('id, nome, chave_pix, tipo')
        .in('tipo', ['fornecedor', 'ambos'])
        .not('chave_pix', 'is', null)
        .order('id')
        .range(from, to),
    ),
  ])

  const deFornecedor: OpcaoPix[] = []
  const chavesVistas = new Set<string>()
  for (const k of chaves) {
    const p = Array.isArray(k.pessoas) ? k.pessoas[0] : k.pessoas
    if (!p) continue
    if (p.tipo !== 'fornecedor' && p.tipo !== 'ambos') continue
    if (k.chave) chavesVistas.add(String(k.chave).trim().toLowerCase())
    deFornecedor.push({
      id: `chave:${k.id}`,
      rotulo: `${p.nome}${k.favorecido && k.favorecido !== p.nome ? ` (${k.favorecido})` : ''} — ${k.chave}${k.banco ? ` · ${k.banco}` : ''}`,
      chave: k.chave as string,
      titular: k.favorecido ?? p.nome,
      origem: 'fornecedor',
    })
  }
  for (const p of pessoasComChave) {
    const chave = String(p.chave_pix ?? '').trim()
    if (!chave) continue
    if (chavesVistas.has(chave.toLowerCase())) continue // já aparece pela tabela de chaves extras
    deFornecedor.push({
      id: `pessoa:${p.id}`,
      rotulo: `${p.nome} — ${chave}`,
      chave,
      titular: p.nome,
      origem: 'fornecedor',
    })
  }
  const fornecedores = deFornecedor.sort((a, b) => a.rotulo.localeCompare(b.rotulo, 'pt-BR'))

  // Fornecedor é destino de QUALQUER loja (a dívida da H2O pode ser de Teresópolis
  // ou de Petrópolis); a conta é só da loja dela.
  for (const c of contas) {
    if (!c.loja_id) continue
    resultado[c.loja_id]?.push({
      id: `conta:${c.id}`,
      rotulo: `${c.nome} — ${c.chave_pix}${c.ativa === false ? ' (conta desativada)' : ''}`,
      chave: c.chave_pix as string,
      titular: c.titular,
      origem: 'conta',
    })
  }
  for (const lojaId of lojaIds) resultado[lojaId].push(...fornecedores)
  return resultado
}

// Trava de versão do "PIX do dia": a tela manda a versão que estava vendo
// (`atualizado_em` da escolha). Se outra pessoa trocou nesse meio-tempo, gravar
// seria desfazer a troca dela sem ninguém perceber — então a gravação é recusada
// com o recado de quem trocou, quando e para qual chave.
//
// ponytail: conferir e gravar são duas idas ao banco, então dois envios no mesmo
// instante (milissegundo) ainda podem passar os dois. O teto é barato: no pior
// caso a pessoa recarrega a tela e salva de novo. Upgrade: update condicional
// (`... .eq('valor->>atualizado_em', versao)` e insert quando ainda não existe).
export function conflitoPixDoDia(atual: PixDoDia | null, versaoNaTela: string): string | null {
  if ((atual?.atualizado_em ?? '') === (versaoNaTela ?? '')) return null
  const recado = 'O PIX do dia desta loja já foi trocado'
  if (!atual?.atualizado_em) return `${recado}. Recarregue a tela (F5), confira e salve de novo.`
  const d = new Date(atual.atualizado_em)
  const quando = Number.isNaN(d.getTime())
    ? ''
    : ` em ${d.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}`
  const por = atual.atualizado_por ? ` por ${atual.atualizado_por}` : ''
  const chave = atual.chave ? ` para a chave ${atual.chave}` : ''
  return `${recado}${por}${quando}${chave}. Recarregue a tela (F5), confira e salve de novo.`
}

// Lê o que está escolhido hoje em cada loja (uma consulta para todas).
export async function lerPixDoDia(supabase: SB, lojaIds: string[]): Promise<Record<string, PixDoDia | null>> {
  const resultado: Record<string, PixDoDia | null> = {}
  if (lojaIds.length === 0) return resultado
  const { data } = await supabase.from('configuracoes')
    .select('chave, valor')
    .in('chave', lojaIds.map(chaveConfig))
  for (const lojaId of lojaIds) {
    const linha = (data ?? []).find((d) => d.chave === chaveConfig(lojaId))
    resultado[lojaId] = (linha?.valor as PixDoDia | null) ?? null
  }
  return resultado
}
