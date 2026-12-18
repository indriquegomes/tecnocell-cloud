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
//   rota da loja (forma_conta_loja) | a conta da rota (ex.: PIX da loja B)
//   forma do cadastro          | conta_destino_id da forma
//   forma desconhecida         | banco ativo (a conta única da loja)

export type FormaParaConta = {
  nome: string | null
  tipo: string | null
  conta_destino_id: string | null
  // Conta da ROTA daquela loja (tabela `forma_conta_loja`), quando existe. Vem de
  // fora porque a rota depende da loja e o núcleo abaixo é puro. Sem rota, a forma
  // usa o conta_destino_id — que é uma conta só e serve às duas lojas.
  conta_rota_id?: string | null
}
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

  // Fiado é dívida do cliente e vale-crédito é abatimento de saldo: nenhum dos dois
  // é dinheiro entrando em conta. Sem esta trava eles caíam no "banco ativo" quando
  // a loja tinha uma conta bancária só — e o fiado inflava o saldo do banco.
  const tipoForma = (forma?.tipo ?? '').toLowerCase()
  if (tipoForma === 'fiado' || tipoForma === 'vale_credito') return null
  // Mesma trava pelo NOME: forma apagada/renomeada não pode virar banco.
  if (texto.includes('fiado') || texto.includes('vale')) return null

  // Dinheiro não é conta bancária: cai onde as vendas em dinheiro caem — o COFRE da
  // loja (o operador deixa o troco na gaveta e guarda o resto no cofre). Sem cofre
  // cadastrado, a conta "Caixa" da loja.
  if (tipoForma === 'dinheiro' || texto === 'dinheiro') {
    const daLoja = (tipo: string) => contas.find((c) => c.tipo === tipo && c.loja_id === lojaId)?.id ?? null
    return daLoja('cofre') ?? daLoja('caixa') ?? null
  }

  // Rota da loja manda: a mesma forma PIX atende as duas lojas, e cada uma tem a
  // sua conta. Sem rota cadastrada, cai no conta_destino_id (uma conta só).
  if (forma?.conta_rota_id) return forma.conta_rota_id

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
  const [{ data: formas }, { data: contas }, { data: rota }] = await Promise.all([
    supabase.from('formas_pagamento').select('id, nome, tipo, ativo, conta_destino_id, loja_id'),
    supabase.from('contas').select('id, tipo, loja_id').eq('ativa', true),
    // Rota por loja (tabela pode não existir em base antiga: erro aqui não pode
    // derrubar a baixa — cai no conta_destino_id, como era antes).
    lojaId
      ? supabase.from('forma_conta_loja').select('forma_id, conta_id').eq('loja_id', lojaId)
      : Promise.resolve({ data: [] as { forma_id: string; conta_id: string }[] }),
  ])
  const contaDaRota = new Map((rota ?? []).map((r) => [(r as { forma_id: string }).forma_id, (r as { conta_id: string }).conta_id]))
  // Forma de OUTRA loja não entra: com "Pagamento Cartão Crédito" existindo nas duas
  // lojas, o find por nome/tipo pegava sempre a primeira e mandava o crédito de
  // Teresópolis para a conta de Petrópolis. Forma sem loja (loja_id nulo) vale para
  // todas, como o PDV já trata.
  //
  // ATIVA primeiro: havia forma desativada (ex.: "Débito PagBank") casando pelo tipo
  // antes da forma viva e devolvendo a conta de outra loja. Inativa fica só como
  // último recurso, para baixa antiga que ainda cita o nome velho da forma.
  const todas = ((formas ?? []) as (FormaParaConta & { id?: string; loja_id?: string | null; ativo?: boolean | null })[])
    .filter((f) => !lojaId || !f.loja_id || f.loja_id === lojaId)
  const ordenadas = [...todas.filter((f) => f.ativo !== false), ...todas.filter((f) => f.ativo === false)]
  const formasDaLoja = ordenadas.map((f) => ({
    ...f,
    conta_rota_id: f.id ? (contaDaRota.get(f.id) ?? null) : null,
  }))
  return resolverContaDaForma(
    formaTexto,
    formasDaLoja,
    (contas ?? []) as ContaRef[],
    lojaId,
  )
}
