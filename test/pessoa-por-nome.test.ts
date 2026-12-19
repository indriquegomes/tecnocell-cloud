// REGRA: nome de fornecedor/cliente não se diferencia por maiúscula nem por acento.
// Ver lib/pessoa-por-nome.ts: a chave é a mesma coluna que o banco mantém
// (`pessoas.nome_norm` = lower(unaccent(nome))), e é ela que liga o lançamento à ficha.
//
// Nasceu do caso de 27/11/2026: o pagamento de mercadoria foi digitado "h2o" e a busca
// era exata — não achou "H2O", não abateu a nota e o valor virou crédito solto.
import test from 'node:test'
import assert from 'node:assert/strict'

import { chaveNome, mesmoNome, escolherPessoaPorNome } from '@/lib/pessoa-por-nome'

test('chave do nome: minúscula e sem acento (igual ao nome_norm do banco)', () => {
  assert.equal(chaveNome('H2O'), 'h2o')
  assert.equal(chaveNome('h2o'), 'h2o')
  assert.equal(chaveNome('João Vítor Maximiano França'), 'joao vitor maximiano franca')
  assert.equal(chaveNome('JOÃO VÍTOR'), 'joao vitor')
  assert.equal(chaveNome(null), '')
  assert.equal(chaveNome(undefined), '')
})

test('o caso que criou o crédito fantasma: "h2o" e "H2O" são a mesma ficha', () => {
  assert.equal(mesmoNome('h2o', 'H2O'), true)
  assert.equal(mesmoNome('H2O', 'h2o'), true)
  assert.equal(mesmoNome(' h2o ', 'H2O'), true)
})

test('acento não separa: "Joao" acha "João"', () => {
  assert.equal(mesmoNome('joao vitor maximiano franca', 'João Vítor Maximiano França'), true)
  assert.equal(mesmoNome('JOÃO', 'Joao'), true)
})

test('nome diferente continua diferente (não cola ficha errada)', () => {
  assert.equal(mesmoNome('H2O', 'H2O DISTRIBUIDORA'), false)
  assert.equal(mesmoNome('Rodrigo Carvalho', 'Rodrigo Carvalho de Rezende Junior'), false)
  assert.equal(mesmoNome('', 'H2O'), false)
  assert.equal(mesmoNome(null, null), false)
})

// REGRA: ficha duplicada com cópia inativa não deixa o fornecedor sem cadastro.
// Caso de 19/12/2026: "INOVA" (fornecedor, ativo) e "inova" (inativo, tipo ambos) —
// com as duas na busca, o financeiro recusava o lançamento dizendo que o fornecedor
// não tem cadastro.
test('nome duplicado: um ativo manda; dois ativos é ambíguo e devolve null', () => {
  assert.equal(escolherPessoaPorNome([{ id: 'a', ativo: true }, { id: 'b', ativo: false }]), 'a')
  assert.equal(escolherPessoaPorNome([{ id: 'b', ativo: false }, { id: 'a', ativo: true }]), 'a')
  assert.equal(escolherPessoaPorNome([{ id: 'a', ativo: true }, { id: 'b', ativo: true }]), null)
  assert.equal(escolherPessoaPorNome([{ id: 'a', ativo: false }, { id: 'b', ativo: false }]), null)
  assert.equal(escolherPessoaPorNome([{ id: 'a', ativo: true }]), 'a')
  assert.equal(escolherPessoaPorNome([{ id: 'a', ativo: false }]), 'a')
  assert.equal(escolherPessoaPorNome([]), null)
})
