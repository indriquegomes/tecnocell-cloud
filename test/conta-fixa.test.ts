// Conta fixa x salário — teste da classificação do pagamento recorrente.
// Roda com: node --import ./test/alias.mjs test/conta-fixa.test.ts
import test from 'node:test'
import assert from 'node:assert/strict'

import { contaFixaDoTitulo, competenciaDoPagamento, descricaoDoPagamento, lojaDoTitulo } from '@/lib/conta-fixa'

test('título de salário continua salário (comportamento antigo não muda)', () => {
  const c = contaFixaDoTitulo('MARIA EDUARDA KAPPLER DA SILVA')
  assert.equal(c.fixa, false)
  assert.equal(c.categoria, 'Salários')
})

test('aluguel é conta fixa da categoria Aluguel', () => {
  const c = contaFixaDoTitulo('Aluguel — loja Petrópolis')
  assert.equal(c.fixa, true)
  assert.equal(c.categoria, 'Aluguel')
})

test('luz, internet, contabilidade, imposto, tarifa e pró-labore caem na categoria certa', () => {
  assert.equal(contaFixaDoTitulo('Energia/Luz — Enel').categoria, 'Energia/Luz')
  assert.equal(contaFixaDoTitulo('Conta de luz da loja').categoria, 'Energia/Luz')
  assert.equal(contaFixaDoTitulo('Internet — Vivo Fibra').categoria, 'Internet/Telefone')
  assert.equal(contaFixaDoTitulo('Telefone da loja').categoria, 'Internet/Telefone')
  assert.equal(contaFixaDoTitulo('Contabilidade — escritório').categoria, 'Contabilidade')
  assert.equal(contaFixaDoTitulo('DAS Simples Nacional').categoria, 'Impostos')
  assert.equal(contaFixaDoTitulo('Tarifa bancária PagBank').categoria, 'Tarifas bancárias')
  assert.equal(contaFixaDoTitulo('Pró-labore — Petrópolis').categoria, 'Pró-labore')
})

test('conta fixa usa o MÊS como competência, salário usa a semana', () => {
  assert.equal(competenciaDoPagamento('2026-12-30', true), 'dezembro/2026')
  assert.equal(competenciaDoPagamento('2027-01-30', true), 'janeiro/2027')
  assert.equal(competenciaDoPagamento('2026-12-30', false), 'semana de 30/12')
})

test('advogado e recarga de celular são conta fixa, cada um na sua categoria', () => {
  const adv = contaFixaDoTitulo('Monteverde & Miller Sociedade De Advogados')
  assert.equal(adv.fixa, true)
  assert.equal(adv.categoria, 'Jurídico')
  assert.equal(contaFixaDoTitulo('Honorários advogado').categoria, 'Jurídico')
  // recarga saiu do "celular" de internet/telefone (categoria que não existe no catálogo)
  const rec = contaFixaDoTitulo('Crédito de celular — recargas')
  assert.equal(rec.fixa, true)
  assert.equal(rec.categoria, 'Outras despesas')
  assert.equal(contaFixaDoTitulo('Internet — Vivo Fibra').categoria, 'Internet/Telefone')
})

test('loja da conta fixa sai do título do lembrete', () => {
  const lojas = [
    { id: 'loja-petropolis', nome: 'Petrópolis' },
    { id: 'loja-teresopolis', nome: 'Teresópolis' },
  ]
  assert.equal(lojaDoTitulo('Aluguel — loja Petrópolis', lojas), 'loja-petropolis')
  assert.equal(lojaDoTitulo('Aluguel + luz + net — loja Teresópolis', lojas), 'loja-teresopolis')
  assert.equal(lojaDoTitulo('Pró-labore — loja Teresópolis', lojas), 'loja-teresopolis')
  // Título sem loja e título que cita as duas: nenhuma resposta única, não chuta.
  assert.equal(lojaDoTitulo('Contabilidade — escritório', lojas), null)
  assert.equal(lojaDoTitulo('Aluguel Petrópolis x Teresópolis', lojas), null)
  assert.equal(lojaDoTitulo('', lojas), null)
})

test('descrição do lançamento: conta fixa traz categoria, nome e mês', () => {
  const conta = contaFixaDoTitulo('Aluguel — loja Petrópolis')
  assert.equal(
    descricaoDoPagamento('Edson Canedo', '2026-12-30', conta),
    'Aluguel — Edson Canedo — dezembro/2026',
  )
})

test('descrição do lançamento: salário continua como sempre foi', () => {
  const conta = contaFixaDoTitulo('BRUNNA FURTADO GONÇALVES')
  assert.equal(
    descricaoDoPagamento('BRUNNA FURTADO GONÇALVES', '2026-12-26', conta),
    'Salário — BRUNNA FURTADO GONÇALVES — semana de 26/12',
  )
})
