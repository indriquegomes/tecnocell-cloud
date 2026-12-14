// Venda casada (conjunto): o preço é do CONJUNTO, não da peça.
// Roda com: node --import ./test/alias.mjs test/venda-casada.test.ts
import test from 'node:test'
import assert from 'node:assert/strict'

import { comboVigente, descontoDaPromo, descontosCombo } from '@/app/painel/pdv/pdv-helpers'
import type { PromoInfo } from '@/app/painel/pdv/page'

const CABO = 'cabo-13477'
const CARREGADOR = 'carregador-car271a'

// cabo R$ 2,30 + carregador R$ 21,50 = R$ 23,80 soltos
const preco: Record<string, number> = { [CABO]: 2.3, [CARREGADOR]: 21.5 }

const promo = {
  id: 'promo-combo',
  nome: 'Cabo + Carregador',
  tipo: 'venda_casada',
  preco_promocional: null,
  x: null,
  y: null,
  valor: null,
  combo: [CABO, CARREGADOR],
  faixas: [
    { quantidade_minima: 1, preco: 19 },    // abaixo de 10 conjuntos: R$ 19,00 o par
    { quantidade_minima: 10, preco: 18.7 }, // 10+ conjuntos: R$ 18,70 o par
  ],
} as PromoInfo

const linha = (produto_id: string, quantidade: number, extra: object = {}) => ({
  produto_id, preco_unitario: preco[produto_id], quantidade, promoSel: 'auto', desconto_valor: null, ...extra,
})
const carrinho = (qCabo: number, qCarregador: number, extra: object = {}) =>
  [linha(CABO, qCabo, extra), linha(CARREGADOR, qCarregador, extra)]

const centavos = (v: number) => Math.round(v * 100)
const pago = (linhas: { produto_id: string | null; preco_unitario: number; quantidade: number }[], d: Record<string, number>) =>
  linhas.reduce((s, l) => s + l.preco_unitario * l.quantidade - (d[l.produto_id!] ?? 0), 0)

test('par completo fecha no preço do conjunto (R$ 19,00)', () => {
  const linhas = carrinho(1, 1)
  assert.equal(centavos(pago(linhas, descontosCombo(promo, linhas))), 1900)
})

test('a partir de 10 conjuntos o par cai para R$ 18,70', () => {
  const linhas = carrinho(10, 10)
  assert.equal(centavos(pago(linhas, descontosCombo(promo, linhas))), 1870 * 10)
})

test('peça sozinha não dá desconto nenhum — é venda casada', () => {
  assert.deepEqual(descontosCombo(promo, carrinho(1, 0)), {})
  assert.deepEqual(descontosCombo(promo, carrinho(0, 3)), {})
  assert.equal(descontoDaPromo(promo, preco[CABO], 1, undefined, carrinho(1, 0), CABO), 0)
})

test('carregador sobrando fica no preço de tabela (3 cabos + 5 carregadores = 3 conjuntos)', () => {
  const linhas = carrinho(3, 5)
  // 3 pares a R$ 19,00 + 2 carregadores soltos a R$ 21,50
  assert.equal(centavos(pago(linhas, descontosCombo(promo, linhas))), 1900 * 3 + 2150 * 2)
})

test('conjunto não pode sair mais caro que as peças soltas (tabela de preço baixa)', () => {
  const barato = [
    { produto_id: CABO, preco_unitario: 2, quantidade: 1 },
    { produto_id: CARREGADOR, preco_unitario: 15, quantidade: 1 },
  ]
  assert.deepEqual(descontosCombo(promo, barato), {})
})

test('somando as linhas, o desconto bate com o preço do conjunto (10 pares + 10 cabos soltos)', () => {
  const linhas = carrinho(20, 10)
  const d = descontosCombo(promo, linhas)
  // 10 conjuntos na faixa de R$ 18,70
  assert.equal(centavos(d[CABO] + d[CARREGADOR]), centavos((23.8 - 18.7) * 10))
  // os 10 cabos sobrando continuam no preço de tabela
  assert.equal(centavos(pago(linhas, d)), centavos(18.7 * 10 + 2.3 * 10))
})

test('rateio fecha ao centavo em preço quebrado (a sobra vai para a última linha)', () => {
  // peças 13,11 + 21,41 = 34,52 · conjunto a 17,26 · 15 conjuntos = 258,90 exatos
  const quebrado = { [CABO]: 13.11, [CARREGADOR]: 21.41 }
  const p = { ...promo, faixas: [{ quantidade_minima: 1, preco: 17.26 }] } as PromoInfo
  const linhas = [
    { produto_id: CABO, preco_unitario: quebrado[CABO], quantidade: 15 },
    { produto_id: CARREGADOR, preco_unitario: quebrado[CARREGADOR], quantidade: 15 },
  ]
  const d = descontosCombo(p, linhas)
  assert.equal(centavos(d[CABO] + d[CARREGADOR]), centavos(15 * (34.52 - 17.26)))
  assert.equal(centavos(pago(linhas, d)), centavos(17.26 * 15))
})

test('linha com promoção de conjunto devolve só a parte dela', () => {
  const linhas = carrinho(1, 1)
  const dCabo = descontoDaPromo(promo, preco[CABO], 1, undefined, linhas, CABO)
  const dCarregador = descontoDaPromo(promo, preco[CARREGADOR], 1, undefined, linhas, CARREGADOR)
  assert.equal(centavos(dCabo + dCarregador), centavos(23.8 - 19))
  assert.ok(dCabo > 0 && dCarregador > 0)
})

test('desconto manual em QUALQUER linha do conjunto derruba o conjunto inteiro', () => {
  // sem isso, cabo manual (1,30) + fatia do carregador (17,16) = 18,46 num par de 19,00
  assert.equal(comboVigente([promo], carrinho(1, 1, { desconto_valor: 1 })), null)
  const soUma = [linha(CABO, 1, { desconto_valor: 1 }), linha(CARREGADOR, 1)]
  assert.equal(comboVigente([promo], soUma), null)
})

test('promoção diferente fixada numa linha do conjunto derruba o conjunto', () => {
  const outra = { id: 'outra', nome: 'outra', tipo: 'valor_direto', preco_promocional: 1, x: null, y: null, valor: null } as PromoInfo
  const linhas = [linha(CABO, 1, { promoSel: 'auto' }), linha(CARREGADOR, 1, { promoSel: outra.id })]
  assert.equal(comboVigente([promo, outra], linhas), null)
})

test('"Sem promoção" numa linha do conjunto derruba o conjunto', () => {
  const linhas = [linha(CABO, 1), linha(CARREGADOR, 1, { promoSel: '' })]
  assert.equal(comboVigente([promo], linhas), null)
})

test('conjunto inteiro elegível (auto ou escolhido) vale', () => {
  const vig = comboVigente([promo], carrinho(1, 1))
  assert.ok(vig)
  assert.equal(centavos(vig!.shares[CABO] + vig!.shares[CARREGADOR]), centavos(23.8 - 19))
  const escolhido = [linha(CABO, 1, { promoSel: promo.id }), linha(CARREGADOR, 1, { promoSel: promo.id })]
  assert.ok(comboVigente([promo], escolhido))
})

test('dois conjuntos que dividem uma peça: vale UM só (a peça não conta duas vezes)', () => {
  const CABO2 = CABO
  const capa = 'capa-x'
  const comboB = {
    ...promo, id: 'promo-b', combo: [CABO2, capa],
    faixas: [{ quantidade_minima: 1, preco: 20 }],
  } as PromoInfo
  const linhas = [
    { produto_id: CABO, preco_unitario: 2.3, quantidade: 1, promoSel: 'auto', desconto_valor: null },
    { produto_id: CARREGADOR, preco_unitario: 21.5, quantidade: 1, promoSel: 'auto', desconto_valor: null },
    { produto_id: capa, preco_unitario: 15, quantidade: 1, promoSel: 'auto', desconto_valor: null },
  ]
  const vig = comboVigente([promo, comboB], linhas)
  assert.ok(vig)
  // o desconto somado é o de UM conjunto, nunca a soma dos dois rateios
  const soma = Object.values(vig!.shares).reduce((s, v) => s + v, 0)
  const totalA = 23.8 - 19
  const totalB = 2.3 + 15 - 20
  assert.ok(Math.abs(soma - Math.max(totalA, totalB)) < 0.005, `soma ${soma}`)
})

test('conjunto de 3 produtos funciona com base de 3 preços', () => {
  const terceiro = 'pelicula-x'
  const p3 = {
    ...promo, id: 'promo-3', combo: [CABO, CARREGADOR, terceiro],
    faixas: [{ quantidade_minima: 1, preco: 25 }],
  } as PromoInfo
  const linhas = [
    { produto_id: CABO, preco_unitario: 2.3, quantidade: 1, promoSel: 'auto', desconto_valor: null },
    { produto_id: CARREGADOR, preco_unitario: 21.5, quantidade: 1, promoSel: 'auto', desconto_valor: null },
    { produto_id: terceiro, preco_unitario: 5, quantidade: 1, promoSel: 'auto', desconto_valor: null },
  ]
  const d = descontosCombo(p3, linhas)
  assert.equal(centavos(pago(linhas, d)), 2500)
})

test('produto repetido nos itens do conjunto não dobra a base', () => {
  const duplicado = { ...promo, combo: [CABO, CARREGADOR, CABO] } as PromoInfo
  const linhas = carrinho(1, 1)
  assert.equal(centavos(pago(linhas, descontosCombo(duplicado, linhas))), 1900)
})

test('sem carrinho no contexto a venda casada não desconta (não quebra a chamada antiga)', () => {
  assert.equal(descontoDaPromo(promo, preco[CABO], 1), 0)
})
