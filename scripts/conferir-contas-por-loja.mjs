// Conferência: para cada loja, QUAL conta recebe o dinheiro de cada forma de pagamento.
// Só LÊ. Serve para provar, depois de mexer em contas/formas, que nada caiu em conta
// de outra loja, em conta inativa ou em lugar nenhum.
//
//   node scripts/conferir-contas-por-loja.mjs
//
// Sai com código 1 se achar problema. Repete a mesma regra de `lib/conta-da-forma.ts`
// (rota por loja → conta de destino da forma → banco ativo da loja) + a regra de
// saldos-contas (dinheiro vai para o cofre da loja).
import { createClient } from '@supabase/supabase-js'
import { env } from '../bot/lib/env.mjs'

const sb = createClient(env('NEXT_PUBLIC_SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'))

// Formas que NÃO movimentam conta: fiado é dívida, vale-crédito abate saldo,
// compensação é abatimento, marketplace não entra em conta da loja.
const SEM_CONTA = new Set(['fiado', 'vale_credito', 'compensacao', 'marketplace'])

const [{ data: lojas }, { data: contas }, { data: formas }, { data: rota }] = await Promise.all([
  sb.from('lojas').select('id, nome').order('nome'),
  sb.from('contas').select('id, nome, tipo, ativa, loja_id'),
  sb.from('formas_pagamento').select('id, nome, tipo, ativo, loja_id, conta_destino_id'),
  sb.from('forma_conta_loja').select('forma_id, loja_id, conta_id'),
])

const contaPorId = new Map((contas ?? []).map((c) => [c.id, c]))

function destino(forma, lojaId) {
  const tipo = (forma.tipo ?? '').toLowerCase()
  if (SEM_CONTA.has(tipo)) return null
  if (tipo === 'dinheiro') {
    const daLoja = (contas ?? []).filter((c) => c.loja_id === lojaId)
    return (daLoja.find((c) => c.tipo === 'cofre') ?? daLoja.find((c) => c.tipo === 'caixa'))?.id ?? null
  }
  const r = (rota ?? []).find((x) => x.forma_id === forma.id && x.loja_id === lojaId)
  if (r) return r.conta_id
  if (forma.conta_destino_id) return forma.conta_destino_id
  const bancos = (contas ?? []).filter((c) => c.tipo === 'banco' && c.ativa)
  const daLoja = bancos.filter((c) => c.loja_id === lojaId)
  if (daLoja.length === 1) return daLoja[0].id
  return null
}

let problemas = 0
for (const loja of lojas ?? []) {
  console.log(`\n=== ${loja.nome} ===`)
  const visiveis = (formas ?? []).filter((f) => f.ativo && (!f.loja_id || f.loja_id === loja.id))
  for (const f of visiveis) {
    const tipo = (f.tipo ?? '').toLowerCase()
    const idDestino = destino(f, loja.id)
    const c = idDestino ? contaPorId.get(idDestino) : null
    let aviso = ''
    if (SEM_CONTA.has(tipo)) aviso = '(não vai para conta — correto)'
    else if (!c) { aviso = '<<< SEM CONTA'; problemas++ }
    else if (!c.ativa) { aviso = '<<< CONTA INATIVA'; problemas++ }
    else if (c.loja_id && c.loja_id !== loja.id) { aviso = '<<< CONTA DE OUTRA LOJA'; problemas++ }
    console.log(` - ${String(f.nome).padEnd(26)} -> ${c ? c.nome : '(nenhuma)'} ${aviso}`)
  }
  const ativas = (contas ?? []).filter((c) => c.loja_id === loja.id && c.ativa).map((c) => c.nome)
  console.log(`   contas ativas: ${ativas.join(' | ')}`)
}

console.log(problemas === 0
  ? '\nOK: nenhuma forma caiu em conta errada, inativa ou vazia.'
  : `\nATENÇÃO: ${problemas} forma(s) com problema de conta.`)
process.exit(problemas === 0 ? 0 : 1)
