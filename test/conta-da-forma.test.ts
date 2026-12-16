// A regra ÚNICA de "de qual conta sai/entra o dinheiro de uma forma".
// Roda com: node --import ./test/alias.mjs test/conta-da-forma.test.ts
//
// Esta regra existia em três cópias (financeiro, PDV, OS) que divergiram: dinheiro
// caía na conta "Caixa" no PDV/OS e em lugar nenhum no Financeiro, e as vendas em
// dinheiro vão para o COFRE. Este teste trava a tabela para não divergir de novo.
import test from 'node:test'
import assert from 'node:assert/strict'

import { resolverContaDaForma, type ContaRef, type FormaParaConta } from '@/lib/conta-da-forma'

const LOJA = 'loja-1'
const OUTRA = 'loja-2'

const contas: ContaRef[] = [
  { id: 'pagbank', tipo: 'banco', loja_id: LOJA },
  { id: 'caixa-loja', tipo: 'caixa', loja_id: LOJA },
  { id: 'cofre-loja', tipo: 'cofre', loja_id: LOJA },
  { id: 'cofre-outra', tipo: 'cofre', loja_id: OUTRA },
]

const formas: FormaParaConta[] = [
  { nome: 'Dinheiro', tipo: 'dinheiro', conta_destino_id: null },
  { nome: 'PIX', tipo: 'pix', conta_destino_id: 'pagbank' },
  { nome: 'Crédito Loja (Fiado)', tipo: 'fiado', conta_destino_id: null },
  { nome: 'Débito PagBank', tipo: 'cartao_debito', conta_destino_id: 'pagbank' },
  { nome: 'Vale Crédito', tipo: 'vale_credito', conta_destino_id: null },
  { nome: 'Compensação', tipo: 'compensacao', conta_destino_id: null },
]

test('PIX e cartão caem no banco da loja', () => {
  assert.equal(resolverContaDaForma('PIX', formas, contas, LOJA), 'pagbank')
  assert.equal(resolverContaDaForma('Débito PagBank', formas, contas, LOJA), 'pagbank')
  assert.equal(resolverContaDaForma('Débito PagBank 3x', formas, contas, LOJA), 'pagbank', 'parcelamento não muda a conta')
})

test('dinheiro cai no COFRE da loja — mesmo lugar das vendas em dinheiro', () => {
  assert.equal(resolverContaDaForma('Dinheiro', formas, contas, LOJA), 'cofre-loja')
  assert.equal(resolverContaDaForma('dinheiro', formas, contas, LOJA), 'cofre-loja')
})

test('dinheiro sem cofre cadastrado cai na conta Caixa da loja', () => {
  const semCofre = contas.filter((c) => c.tipo !== 'cofre')
  assert.equal(resolverContaDaForma('Dinheiro', formas, semCofre, LOJA), 'caixa-loja')
})

test('dinheiro não usa o cofre de OUTRA loja', () => {
  assert.equal(resolverContaDaForma('Dinheiro', formas, contas, OUTRA), 'cofre-outra')
  const soDaLoja1 = contas.filter((c) => c.loja_id === LOJA)
  assert.equal(resolverContaDaForma('Dinheiro', formas, soDaLoja1, OUTRA), null, 'sem conta da loja, nenhuma conta')
})

test('compensação não mexe em conta nenhuma', () => {
  assert.equal(resolverContaDaForma('Compensação', formas, contas, LOJA), null)
  assert.equal(resolverContaDaForma('compensacao', formas, contas, LOJA), null)
  assert.equal(resolverContaDaForma('COMPENSAÇÃO (abatimento)', formas, contas, LOJA), null)
})

test('"fora do app" não mexe em conta nenhuma — nem na chave, nem no rótulo', () => {
  // O bug real: `fora_do_app` (PIX de conta pessoal) caía no banco ativo e
  // descontava o PagBank de um dinheiro que nunca passou por ele.
  assert.equal(resolverContaDaForma('fora_do_app', formas, contas, LOJA), null)
  assert.equal(resolverContaDaForma('Fora do app (WhatsApp)', formas, contas, LOJA), null)
  assert.equal(resolverContaDaForma('FORA DO APP', formas, contas, LOJA), null)
})

test('forma vazia não resolve conta', () => {
  assert.equal(resolverContaDaForma('', formas, contas, LOJA), null)
  assert.equal(resolverContaDaForma(null, formas, contas, LOJA), null)
  assert.equal(resolverContaDaForma('   ', formas, contas, LOJA), null)
})

test('forma desconhecida cai no banco ativo (o PIX das duas lojas é um só)', () => {
  assert.equal(resolverContaDaForma('Forma que não existe', formas, contas, LOJA), 'pagbank')
})

test('forma sem conta de destino não inventa banco se houver mais de um', () => {
  // Vale-crédito e fiado são barrados antes (não é dinheiro entrando em conta); aqui
  // o caso é a forma comum sem destino: com um banco só ela cai nele, com dois ela
  // não chuta.
  const comOutros: FormaParaConta[] = [...formas, { nome: 'Outros', tipo: 'outros', conta_destino_id: null }]
  const doisBancos = [...contas, { id: 'ton', tipo: 'banco', loja_id: OUTRA }]
  assert.equal(resolverContaDaForma('Outros', comOutros, doisBancos, LOJA), 'pagbank', 'banco da própria loja')
  assert.equal(resolverContaDaForma('Outros', comOutros, doisBancos, null), null, 'sem loja e com dois bancos, não chuta')
})

test('rota da loja manda sobre o destino da forma (PIX de cada loja na sua conta)', () => {
  // PIX é UMA forma que atende as duas lojas; a rota (forma_conta_loja) decide a
  // conta por loja. Sem isso, o PIX de Teresópolis caía na conta de Petrópolis.
  const comRota: FormaParaConta[] = formas.map((f) =>
    f.tipo === 'pix' ? { ...f, conta_rota_id: 'cofre-outra' } : f,
  )
  assert.equal(resolverContaDaForma('PIX', comRota, contas, OUTRA), 'cofre-outra', 'rota da loja vence')
  assert.equal(resolverContaDaForma('PIX', formas, contas, OUTRA), 'pagbank', 'sem rota, cai no destino da forma')
})

test('fiado e vale-crédito não caem em conta de banco nenhuma', () => {
  // Loja com UMA conta bancária ativa: sem a trava, o fallback "banco ativo"
  // creditava fiado (dívida) e vale-crédito (abate saldo) no banco.
  const umaSo = contas.filter((c) => c.tipo !== 'banco' || c.loja_id === LOJA)
  assert.equal(resolverContaDaForma('Crédito Loja (Fiado)', formas, umaSo, LOJA), null)
  assert.equal(resolverContaDaForma('Vale Crédito', formas, umaSo, LOJA), null)
  assert.equal(resolverContaDaForma('Crédito Loja (Fiado)', formas, contas, LOJA), null)
})
