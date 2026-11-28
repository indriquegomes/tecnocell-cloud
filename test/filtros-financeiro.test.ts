// REGRA: "A Pagar" = o que FALTA pagar; "A Receber" = o que FALTA receber.
//
// 1) as duas abas carregam status=pendente no link (sem isso a lista mostrava
//    também o já pago e a opção perdia o sentido — 28/11/2026);
// 2) o filtro "pendente" é `status = 'pendente'` — CANCELADO não é pendente
//    (conta cancelada não é dívida; antes era `<> 'pago'` e puxava 762
//    canceladas de nov/2026 para dentro da aba).
//
// Sem rede: um builder falso registra as chamadas que aplicarFiltros faz.
import test from 'node:test'
import assert from 'node:assert/strict'

import { aplicarFiltros } from '@/lib/financeiro-filtros'
import { ABAS_FINANCEIRO } from '@/lib/abas-financeiro'
import { hojeSP } from '@/lib/utils'

type Chamada = { metodo: string; args: unknown[] }

function builderFalso() {
  const calls: Chamada[] = []
  const b: Record<string, unknown> = { calls }
  for (const m of ['eq', 'neq', 'or', 'is', 'in', 'gte', 'lte', 'lt', 'not', 'filter']) {
    b[m] = (...args: unknown[]) => { calls.push({ metodo: m, args }); return b }
  }
  return b as { calls: Chamada[] } & Record<string, unknown>
}

const filtroDe = (calls: Chamada[], coluna: string) => calls.filter((c) => c.args[0] === coluna)

test('abas A Receber e A Pagar abrem filtrando só o que está pendente', () => {
  const receber = ABAS_FINANCEIRO.find((t) => t.key === 'receber')!
  const pagar = ABAS_FINANCEIRO.find((t) => t.key === 'pagar')!
  assert.match(receber.href, /tipo=receber/)
  assert.match(receber.href, /status=pendente/)
  assert.match(pagar.href, /tipo=pagar/)
  assert.match(pagar.href, /status=pendente/)
  // a aba "Todos" continua mostrando o registro inteiro (sem status)
  const todos = ABAS_FINANCEIRO.find((t) => t.key === 'lancamentos')!
  assert.doesNotMatch(todos.href, /status=/)
})

test('filtro pendente exclui cancelado (cancelado não é dívida)', () => {
  const q = builderFalso()
  aplicarFiltros(q, { status: 'pendente' }, { lojaEfetiva: 'todas' })
  const status = filtroDe(q.calls, 'status')
  assert.deepEqual(status.map((c) => [c.metodo, c.args[1]]), [['eq', 'pendente']])
})

test('filtro vencido = pendente e atrasado (também sem cancelado)', () => {
  const q = builderFalso()
  aplicarFiltros(q, { status: 'vencido' }, { lojaEfetiva: 'todas' })
  assert.deepEqual(filtroDe(q.calls, 'status').map((c) => [c.metodo, c.args[1]]), [['eq', 'pendente']])
  const venc = filtroDe(q.calls, 'data_vencimento').find((c) => c.metodo === 'lt')
  assert.equal(venc?.args[1], hojeSP())
})

test('filtro pago continua sendo só pago; sem status mostra tudo', () => {
  const qPago = builderFalso()
  aplicarFiltros(qPago, { status: 'pago' }, { lojaEfetiva: 'todas' })
  assert.deepEqual(filtroDe(qPago.calls, 'status').map((c) => [c.metodo, c.args[1]]), [['eq', 'pago']])

  const qTodos = builderFalso()
  aplicarFiltros(qTodos, {}, { lojaEfetiva: 'todas' })
  assert.equal(filtroDe(qTodos.calls, 'status').length, 0)
})

test('tipo da aba separa pagar de receber', () => {
  const q = builderFalso()
  aplicarFiltros(q, { tipo: 'pagar', status: 'pendente' }, { lojaEfetiva: 'todas' })
  assert.deepEqual(filtroDe(q.calls, 'tipo').map((c) => [c.metodo, c.args[1]]), [['eq', 'pagar']])
})
