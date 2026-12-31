// Impressão e link externo sem depender de window.open (30 e 31/12/2026 a tela Saúde
// registrou "window.open is not a function" no PDV e em Relatórios).
// Roda com: node --import ./test/alias.mjs test/imprimir.test.ts
import test from 'node:test'
import assert from 'node:assert/strict'

import { temWindowOpen, imprimirHtml, abrirLinkExterno } from '@/lib/imprimir'

test('detecta window.open disponível e ausente', () => {
  assert.equal(temWindowOpen({ open: () => null }), true)
  assert.equal(temWindowOpen({}), false)
  assert.equal(temWindowOpen(null), false)
  assert.equal(temWindowOpen({ open: undefined }), false)
})

test('imprimirHtml não lança quando window.open não existe (cai no iframe)', () => {
  // sem DOM no node: o fallback devolve false, mas não pode explodir
  assert.doesNotThrow(() => imprimirHtml('<html><body>teste</body></html>'))
})

test('abrirLinkExterno não lança quando window.open não existe', () => {
  assert.doesNotThrow(() => abrirLinkExterno('https://wa.me/?text=oi'))
})
