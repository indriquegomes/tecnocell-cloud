import type { createServiceClient } from '@/lib/supabase/server'
import { ehCompensacao } from '@/lib/formas-pagamento'

type SB = Awaited<ReturnType<typeof createServiceClient>>

// DE QUAL CONTA SAI (OU ENTRA) O DINHEIRO DE UMA FORMA — REGRA ÚNICA DO SISTEMA.
//
// Antes esta regra existia em TRÊS cópias que já tinham divergido:
//   • lib/conta-da-forma.ts   (financeiro)  dinheiro → nenhuma conta
//   • pdv/actions.ts contaDaFormaTexto      dinheiro → conta "Caixa" da loja
//   • os/actions.ts  contaDaFormaOS         dinheiro → conta "Caixa" da loja
// E as vendas em dinheiro (lib/saldos-contas.ts) caem no COFRE da loja, não no caixa.
// Resultado: o mesmo dinheiro entrava em lugares diferentes conforme a tela, e as
// contas do app não fechavam com o extrato/o cofre. Agora é UMA função, usada por
// Financeiro, PDV (F9), OS e qualquer tela nova.
//
// TABELA (é o que o teste `test/conta-da-forma.test.ts` trava):
//
//   forma                      | conta
//   ---------------------------|------------------------------------------------
//   vazia                      | nenhuma
//   Compensação                | nenhuma  (dívidas se anulam)
//   fora_do_app / "fora do app"| nenhuma  (não passou pelo app nem pelo banco)
//   Dinheiro                   | cofre da loja (senão caixa da loja) — mesma
//                              | escolha das vendas em dinheiro (saldos-contas)
//   forma do cadastro          | conta_destino_id da forma
//   forma desconhecida         | banco ativo (a conta única da loja)

export type FormaParaConta = { nome: string | null; tipo: string | null; conta_destino_id: string | null }
export type ContaRef = { id: string; tipo: string | null; loja_id: string | null }

/**
 * Núcleo puro da regra — sem banco, para o teste rodar sem PostgREST.
 * Recebe as formas e contas já carregadas.
 */
export function resolverContaDaForma(
  formaTexto: string | null | undefined,
  formas: FormaParaConta[],
  contas: ContaRef[],
  lojaId?: string | null,
): string | null {
  // "Crédito TON 3x" → "crédito ton": a conta é da forma, não importa o parcelamento.
  const texto = (formaTexto ?? '').trim().toLowerCase().replace(/\s+\d+x$/, '')
  if (!texto) return null

  // Formas que NÃO movimentam conta nenhuma.
  if (ehCompensacao(formaTexto)) return null
  // Chave e rótulo da mesma coisa: `fora_do_app` é o que a tela de Devoluções grava
  // ("PIX de conta pessoal"), e `Fora do app (WhatsApp)` é o rótulo que aparece.
  // Tratar só uma das grafias deixava a outra cair no banco ativo — dinheiro que
  // nunca passou pela conta descontava o PagBank.
  if (texto.startsWith('fora') || texto.includes('fora do app')) return null

  const forma = formas.find((f) => (f.nome ?? '').toLowerCase() === texto || (f.tipo ?? '').toLowerCase() === texto)

  // Dinheiro não é conta bancária: cai onde as vendas em dinheiro caem — o COFRE da
  // loja (o operador deixa o troco na gaveta e guarda o resto no cofre). Sem cofre
  // cadastrado, a conta "Caixa" da loja.
  if ((forma?.tipo ?? '') === 'dinheiro' || texto === 'dinheiro') {
    const daLoja = (tipo: string) => contas.find((c) => c.tipo === tipo && c.loja_id === lojaId)?.id ?? null
    return daLoja('cofre') ?? daLoja('caixa') ?? null
  }

  if (forma?.conta_destino_id) return forma.conta_destino_id

  // Forma sem destino (ou forma que não existe mais): banco ativo — a conta é UMA
  // neste sistema (o PIX das duas lojas encosta no PagBank).
  const bancos = contas.filter((c) => c.tipo === 'banco')
  const daLoja = lojaId ? bancos.filter((c) => c.loja_id === lojaId) : []
  if (daLoja.length === 1) return daLoja[0].id
  if (bancos.length === 1) return bancos[0].id
  return null
}

/** Versão que consulta o banco: carrega formas e contas ativas e aplica a regra. */
export async function contaDaForma(
  supabase: SB,
  formaTexto: string | null | undefined,
  lojaId?: string | null,
): Promise<string | null> {
  const texto = (formaTexto ?? '').trim()
  if (!texto) return null
  const [{ data: formas }, { data: contas }] = await Promise.all([
    supabase.from('formas_pagamento').select('nome, tipo, conta_destino_id'),
    supabase.from('contas').select('id, tipo, loja_id').eq('ativa', true),
  ])
  return resolverContaDaForma(
    formaTexto,
    (formas ?? []) as FormaParaConta[],
    (contas ?? []) as ContaRef[],
    lojaId,
  )
}
