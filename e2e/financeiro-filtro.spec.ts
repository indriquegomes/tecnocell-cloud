import { test, expect } from '@playwright/test'
import { login } from './helpers'

// FILTRO DO FINANCEIRO — limpar tem que limpar.
//
// Reclamação de 29/11/2026: "não zera o filtro mesmo depois de limpar várias vezes".
// Causa: os campos do painel "+ Filtros" (e o Período, que só escreve neles) existiam
// no DOM apenas com o painel aberto — escolhido o mês com o painel fechado, o valor não
// ia no envio e a tela parecia travada. E o estado do formulário não voltava a espelhar
// a URL, então "Limpar tudo" e o ✕ da etiqueta deixavam o valor antigo no campo e ele
// voltava a filtrar no Filtrar seguinte.
//
// Só LÊ: não cria, não paga, não apaga lançamento nenhum.
test('filtro limpa de verdade e o período aplica com o painel + Filtros fechado', async ({ page }) => {
  test.setTimeout(120_000)
  await login(page)
  await page.goto('/painel/financeiro?tipo=pagar')

  const campoBusca = page.locator('input[name="busca"]')

  // 1. Filtra por texto e o campo continua mostrando o que foi filtrado.
  await campoBusca.fill('royal')
  await page.getByRole('button', { name: 'Filtrar' }).click()
  await page.waitForURL(/busca=royal/)
  await expect(campoBusca).toHaveValue('royal')

  // 2. O ✕ da etiqueta tira o filtro da URL E do campo.
  await page.locator('a', { hasText: 'Texto: royal' }).first().click()
  await page.waitForURL((u) => !u.search.includes('busca='))
  await expect(campoBusca).toHaveValue('')

  // 3. Filtro pela URL e depois "Limpar tudo": volta ao retrato do dia, na MESMA aba.
  await page.goto('/painel/financeiro?tipo=pagar&pessoa=Royal')
  await expect(page.locator('input[name="pessoa"]')).toHaveValue('Royal')
  await page.getByRole('link', { name: 'Limpar tudo' }).click()
  await page.waitForURL((u) => !u.search.includes('pessoa='))
  expect(page.url()).toContain('tipo=pagar')
  await expect(page.locator('input[name="pessoa"]')).toHaveValue('')
  await expect(campoBusca).toHaveValue('')

  // 4. Período com o painel + Filtros FECHADO: out/2026 tem que ir junto no envio.
  await page.locator('select:has(option[value="tudo"])').selectOption({ index: 1 })
  await page.waitForURL(/de=2026-10-01/)
  await expect(page).toHaveURL(/ate=2026-10-31/)
  await expect(page.locator('select:has(option[value="tudo"])')).not.toHaveValue('0')
})
