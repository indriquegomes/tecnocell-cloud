// Teste da porteira da chave PIX da conta: chave de fornecedor não pode virar
// chave de conta da loja. O defeito que isso impede já aconteceu: o CNPJ do
// fornecedor H2O (67.262.680/0001-92) ficou como chave da Conta Principal
// Teresópolis e o bot passou a mandar o PIX da loja para a empresa errada.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { normalizaChave, fornecedorDonoDaChave, erroChaveDeFornecedor } from '@/lib/chave-conta'

const H2O = { chave: '67.262.680/0001-92', nome: 'H2O' }
const CNPJS = ['69.719.272/0001-42', '38.216.415/0001-70']

test('normaliza tira pontuação e caixa: a mesma chave escrita de dois jeitos casa', () => {
  assert.equal(normalizaChave('67.262.680/0001-92'), normalizaChave('67262680000192'))
  assert.equal(normalizaChave('AtrativaAcessorioss@Gmail.com'), normalizaChave('atrativaacessorioss@gmail.com'))
  assert.equal(normalizaChave(null), '')
})

test('chave do fornecedor não passa como chave de conta, em qualquer formato', () => {
  assert.equal(fornecedorDonoDaChave('67.262.680/0001-92', [H2O], CNPJS), 'H2O')
  assert.equal(fornecedorDonoDaChave('67262680000192', [H2O], CNPJS), 'H2O')
})

test('o CNPJ da própria loja continua liberado na conta', () => {
  const cadastro = [H2O, { chave: '38.216.415/0001-70', nome: 'TECNOCELL PETROPOLIS' }, { chave: '69.719.272/0001-42', nome: 'TECNOCELL TERESOPOLIS' }]
  assert.equal(fornecedorDonoDaChave('38.216.415/0001-70', cadastro, CNPJS), null)
  assert.equal(fornecedorDonoDaChave('69719272000142', cadastro, CNPJS), null)
})

test('chave nova, que ninguém cadastrou, passa', () => {
  assert.equal(fornecedorDonoDaChave('(24) 99999-0000', [H2O], CNPJS), null)
  assert.equal(fornecedorDonoDaChave('', [H2O], CNPJS), null)
  assert.equal(fornecedorDonoDaChave(null, [H2O], CNPJS), null)
})

test('a mensagem de erro diz o nome do fornecedor e o caminho certo', () => {
  const msg = erroChaveDeFornecedor('67.262.680/0001-92', 'H2O')
  assert.match(msg, /H2O/)
  assert.match(msg, /PIX do dia/)
})
