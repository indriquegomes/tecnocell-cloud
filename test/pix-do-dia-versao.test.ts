// Teste da trava de versão do "PIX do dia". O PIX do dia é UMA escolha por loja
// (não por login): quem salva por último manda. O defeito que isso impede é a
// tela velha: alguém abre Contas de manhã, outra pessoa troca a chave às 12h, e a
// primeira clica em "Salvar" — o app devolvia a chave antiga em silêncio e o
// cliente passava a receber o PIX da conta errada.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { conflitoPixDoDia } from '@/lib/pix-do-dia-bot'

const escolha = {
  opcao_id: 'chave:abc',
  rotulo: 'H2O — 67.262.680/0001-92',
  chave: '67.262.680/0001-92',
  titular: 'H2O',
  atualizado_em: '2026-12-25T11:12:00.000Z',
  atualizado_por: 'Indrique Gomes França',
}

test('a mesma versão na tela e no banco: pode salvar', () => {
  assert.equal(conflitoPixDoDia(escolha, escolha.atualizado_em), null)
})

test('ninguém escolheu nada (padrão) e a tela também viu vazio: pode salvar', () => {
  assert.equal(conflitoPixDoDia(null, ''), null)
})

test('outra pessoa trocou: recusa e diz quem, quando e para qual chave', () => {
  const msg = conflitoPixDoDia(escolha, '') // tela viu "nada escolhido"
  assert.ok(msg)
  assert.match(msg, /já foi trocado/)
  assert.match(msg, /Indrique Gomes França/)
  assert.match(msg, /25\/12, 08:12/) // 11:12 UTC = 08:12 em São Paulo
  assert.match(msg, /67\.262\.680\/0001-92/)
  assert.match(msg, /Recarregue a tela/)
})

test('a tela tinha uma escolha antiga e o banco já está em outra: recusa', () => {
  const msg = conflitoPixDoDia(escolha, '2026-12-24T13:00:00.000Z')
  assert.ok(msg)
  assert.match(msg, /Recarregue a tela/)
})

test('banco com escolha e tela sem versão (tela velha, de antes da trava): recusa', () => {
  const msg = conflitoPixDoDia(escolha, undefined as unknown as string)
  assert.ok(msg)
})
