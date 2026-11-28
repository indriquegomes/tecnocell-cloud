// REGRA: "Gerar folha" não duplica a conta mensal do salário.
// Ver lib/folha.ts: o recorte é o MÊS do vencimento (não o dia), e a soma das
// linhas 'Salários' do mês que fecha o salário do cadastro prova que a conta já
// existe. Semanais/adiantamentos parciais não bloqueiam.
import test from 'node:test'
import assert from 'node:assert/strict'

import { inicioDoMes, fimDoMes, salarioJaCoberto } from '@/lib/folha'

test('janela do mês do vencimento', () => {
  assert.equal(inicioDoMes('2026-11-28'), '2026-11-01')
  assert.equal(fimDoMes('2026-11-28'), '2026-11-30')
  assert.equal(fimDoMes('2026-02-10'), '2026-02-28')
  assert.equal(fimDoMes('2028-02-10'), '2028-02-29') // ano bissexto
})

test('folha manual no mês cobre a geração (caso 11/2026)', () => {
  // Linha manual "Salário novembro/2026 — Leticia" (venc 30/11) + gerada (28/11):
  // a soma 1.621 == salário do cadastro → não gera de novo.
  assert.equal(salarioJaCoberto(1621, 1621), true)
})

test('adiantamento parcial NÃO bloqueia a geração', () => {
  // Semanais pagos à Vitória somavam 609,47 de um salário de 1.621.
  assert.equal(salarioJaCoberto(609.47, 1621), false)
})

test('semanais + complemento cobrem o mês (caso João Vítor)', () => {
  assert.equal(salarioJaCoberto(2040 + 110, 2150), true)
})

test('soma acima do salário também cobre; mês vazio gera', () => {
  assert.equal(salarioJaCoberto(1700, 1621), true)
  assert.equal(salarioJaCoberto(0, 1621), false)
})
