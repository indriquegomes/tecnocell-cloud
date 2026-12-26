// Teste da permissão do "PIX do dia". Trocar a chave que o bot manda ao cliente
// NÃO pode vir de graça com o módulo Financeiro: era assim que seis pessoas além do
// dono conseguiam apontar o PIX da loja para outra conta. Agora é permissão própria
// (`pix_do_dia`), concedida só a quem o dono liberar — master sempre pode.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { TODAS_PERMISSOES, temPermissao } from '@/lib/permissoes'

const FINANCEIRO_COMPLETO = [
  'pdv', 'vendas', 'devolucoes', 'os', 'pedidos', 'clientes', 'produtos', 'estoque', 'compras',
  'notas_entrada', 'financeiro', 'fiados', 'relatorios', 'venda_desconto', 'produto_custo',
  'crediario_receber', 'financeiro_lancar',
]

test('pix_do_dia está no catálogo de permissões', () => {
  assert.ok(TODAS_PERMISSOES.some((p) => p.key === 'pix_do_dia'))
})

test('ter o Financeiro inteiro não dá o PIX do dia', () => {
  assert.equal(temPermissao(FINANCEIRO_COMPLETO, 'pix_do_dia', false), false)
})

test('master pode trocar o PIX do dia', () => {
  assert.equal(temPermissao([], 'pix_do_dia', true), true)
})

test('quem recebeu a permissão pix_do_dia pode trocar', () => {
  assert.equal(temPermissao([...FINANCEIRO_COMPLETO, 'pix_do_dia'], 'pix_do_dia', false), true)
})
