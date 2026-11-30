// Forma "Compensação" — dívidas que se anulam não mexem em banco nem gaveta.
// Roda com: node --import ./test/alias.mjs test/compensacao.test.ts
import test from 'node:test'
import assert from 'node:assert/strict'

import { ehCompensacao } from '@/lib/formas-pagamento'
import { validarEntradaLancamento } from '@/lib/validacao-lancamento'

test('reconhece a forma compensação digitada de qualquer jeito', () => {
  for (const nome of ['Compensação', 'COMPENSAÇÃO', 'compensacao', ' Compensação ', 'compensação (abatimento)']) {
    assert.equal(ehCompensacao(nome), true, nome)
  }
})

test('não confunde compensação com as formas de dinheiro de verdade', () => {
  for (const nome of ['PIX', 'Dinheiro', 'Vale Crédito', 'Crédito Loja (Fiado)', '', null, undefined, 'Cartão Compra']) {
    assert.equal(ehCompensacao(nome), false, String(nome))
  }
})

test('conta a pagar quitada pode ficar SEM conta quando é compensação', () => {
  // O caso de 30/11/2026: crédito do entregador abatendo a nota de um cliente.
  // Em PIX o porteiro recusava por falta de conta — e resolveu conta no PagBank,
  // criando saída de dinheiro que não existiu.
  const r = validarEntradaLancamento({
    categoria: 'Frete / Entrega',
    forma: 'Compensação',
    tipo: 'pagar',
    quitado: true,
    contaId: null,
    formasValidas: ['PIX', 'Dinheiro', 'Compensação'],
  })
  assert.deepEqual(r, { ok: true })
})

test('a mesma linha em PIX sem conta continua recusada', () => {
  const r = validarEntradaLancamento({
    categoria: 'Frete / Entrega',
    forma: 'PIX',
    tipo: 'pagar',
    quitado: true,
    contaId: null,
    formasValidas: ['PIX', 'Dinheiro', 'Compensação'],
  })
  assert.equal(r.ok, false)
  if (!r.ok) assert.match(r.erro, /Compensação/)
})
