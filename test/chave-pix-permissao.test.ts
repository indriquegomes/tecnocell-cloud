// Teste da permissão da chave PIX da CONTA da loja. Trocar a chave (ou o titular) não
// pode vir de graça com o módulo Financeiro nem com o Fiados: foi por uma porta sem
// trava que a chave do fornecedor H2O virou chave da Conta Principal Teresópolis e o PIX
// do cliente passou a ser tratado como dinheiro nosso — o abatimento do fornecedor parou.
// Agora é permissão própria (`chave_pix`), de quem o dono liberar — master sempre pode.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { TODAS_PERMISSOES, temPermissao } from '@/lib/permissoes'

const FINANCEIRO_COMPLETO = [
  'pdv', 'vendas', 'devolucoes', 'os', 'pedidos', 'clientes', 'produtos', 'estoque', 'compras',
  'notas_entrada', 'financeiro', 'fiados', 'relatorios', 'venda_desconto', 'produto_custo',
  'crediario_receber', 'financeiro_lancar',
]

test('chave_pix está no catálogo de permissões', () => {
  assert.ok(TODAS_PERMISSOES.some((p) => p.key === 'chave_pix'))
})

test('ter o Financeiro e o Fiados não dá a chave PIX da conta', () => {
  assert.equal(temPermissao(FINANCEIRO_COMPLETO, 'chave_pix', false), false)
})

test('master pode trocar a chave PIX da conta', () => {
  assert.equal(temPermissao([], 'chave_pix', true), true)
})

test('quem recebeu a permissão chave_pix pode trocar', () => {
  assert.equal(temPermissao([...FINANCEIRO_COMPLETO, 'chave_pix'], 'chave_pix', false), true)
})
