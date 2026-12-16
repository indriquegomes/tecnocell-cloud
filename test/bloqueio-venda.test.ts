// Cliente bloqueado para compra — teste da trava do PDV.
// Roda com: node --import ./test/alias.mjs test/bloqueio-venda.test.ts
import test from 'node:test'
import assert from 'node:assert/strict'

import { erroClienteBloqueado, erroCadastroSemAtendimento, nomePareceCadastro } from '@/lib/bloqueio-venda'

test('cliente sem bloqueio vende normalmente', () => {
  assert.equal(erroClienteBloqueado({ bloqueado: false, motivo: 'deve R$ 80' }, false), null)
  assert.equal(erroClienteBloqueado(null, false), null)
  assert.equal(erroClienteBloqueado(undefined, false), null)
})

test('cliente bloqueado sem liberação é recusado e o motivo aparece na mensagem', () => {
  const erro = erroClienteBloqueado({ bloqueado: true, motivo: 'DEVE R$ 80 HÁ 74 DIAS' }, false)
  assert.ok(erro)
  assert.match(erro!, /BLOQUEADO/)
  assert.match(erro!, /DEVE R\$ 80 HÁ 74 DIAS/)
  assert.match(erro!, /senha de liberação/)
})

test('bloqueado sem motivo escrito na ficha a venda continua recusada', () => {
  const erro = erroClienteBloqueado({ bloqueado: true, motivo: null }, false)
  assert.ok(erro)
  assert.match(erro!, /BLOQUEADO/)
})

test('senha de liberação conferida no servidor deixa a venda passar', () => {
  assert.equal(erroClienteBloqueado({ bloqueado: true, motivo: 'calote' }, true), null)
})

test('liberação NÃO vale para cliente sem bloqueio nenhum (não inventa bloqueio)', () => {
  assert.equal(erroClienteBloqueado({ bloqueado: false }, true), null)
})

// --- OS nova: cadastro inativo ou bloqueado não recebe atendimento ---
// A trava aqui NÃO tem senha de liberação: é o cadastro que barra a OS.

test('cadastro ativo e sem bloqueio abre OS normalmente', () => {
  assert.equal(erroCadastroSemAtendimento({ nome: 'CLIENTE', ativo: true, bloqueado: false, motivo: null }), null)
  assert.equal(erroCadastroSemAtendimento(null), null)
  assert.equal(erroCadastroSemAtendimento(undefined), null)
})

test('cadastro inativado é barrado e a mensagem traz o nome', () => {
  const erro = erroCadastroSemAtendimento({ nome: 'ALMA TECH ACESSÓRIOS', ativo: false, bloqueado: false, motivo: null })
  assert.ok(erro)
  assert.match(erro!, /ALMA TECH ACESSÓRIOS/)
  assert.match(erro!, /INATIVO/)
})

test('cliente bloqueado para venda é barrado na OS mesmo com cadastro ativo, e o motivo aparece', () => {
  const erro = erroCadastroSemAtendimento({
    nome: 'CLIENTE BLOQUEADO', ativo: true, bloqueado: true, motivo: 'SALDO VENCIDO DESDE 13/09/2026',
  })
  assert.ok(erro)
  assert.match(erro!, /BLOQUEADO/)
  assert.match(erro!, /SALDO VENCIDO DESDE 13\/09\/2026/)
})

test('bloqueado sem motivo escrito na ficha continua barrado', () => {
  const erro = erroCadastroSemAtendimento({ nome: 'CLIENTE', ativo: true, bloqueado: true, motivo: null })
  assert.ok(erro)
  assert.match(erro!, /BLOQUEADO/)
})

test('cliente bloqueado E inativado cai na mensagem de bloqueio (o motivo não some)', () => {
  const erro = erroCadastroSemAtendimento({ nome: 'CLIENTE', ativo: false, bloqueado: true, motivo: 'calote' })
  assert.ok(erro)
  assert.match(erro!, /BLOQUEADO/)
  assert.match(erro!, /calote/)
})

// --- nome digitado à mão: a OS não pode passar por fora do bloqueio ---

test('nome digitado igual ao cadastro barrado casa', () => {
  assert.equal(nomePareceCadastro('ALMA TECH ACESSÓRIOS', 'ALMA TECH ACESSÓRIOS'), true)
  assert.equal(nomePareceCadastro('alma tech acessórios', 'ALMA TECH ACESSÓRIOS'), true)
  assert.equal(nomePareceCadastro('alma tech acessorios', 'ALMA TECH ACESSÓRIOS'), true)
})

test('nome digitado só com o começo do cadastro barrado também casa', () => {
  assert.equal(nomePareceCadastro('ALMA TECH', 'ALMA TECH ACESSÓRIOS'), true)
  assert.equal(nomePareceCadastro('ALMA TECH ACESSÓRIOS LTDA', 'ALMA TECH ACESSÓRIOS'), true)
})

test('cadastro diferente não casa, meio nome não casa e nome curto não barra ninguém', () => {
  assert.equal(nomePareceCadastro('ALMA TECH ACESSÓRIOS', 'VIDEO SAT S/C LTDA'), false)
  assert.equal(nomePareceCadastro('ALMA TECHS', 'ALMA TECH ACESSÓRIOS'), false)
  assert.equal(nomePareceCadastro('DR', 'DR.CELL'), false)
  assert.equal(nomePareceCadastro('', 'ALMA TECH ACESSÓRIOS'), false)
  assert.equal(nomePareceCadastro('ALMA TECH', null), false)
})

test('pontuação do cadastro não atrapalha o casamento do nome digitado', () => {
  // cadastros reais com ponto e barra: "DR.CELL" e "VIDEO SAT S/C LTDA"
  assert.equal(nomePareceCadastro('DR CELL', 'DR.CELL'), true)
  assert.equal(nomePareceCadastro('dr.cell', 'DR.CELL'), true)
  assert.equal(nomePareceCadastro('VIDEO SAT S C LTDA', 'VIDEO SAT S/C LTDA'), true)
  assert.equal(nomePareceCadastro('VIDEO SAT', 'VIDEO SAT S/C LTDA'), true)
})
