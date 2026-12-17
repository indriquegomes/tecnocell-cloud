import { test, expect } from '@playwright/test'
import { login } from './helpers'

// Conferência de Petrópolis: as contas cadastradas têm que aparecer com o nome certo
// na tela de Contas, e o PDV tem que abrir na loja de Petrópolis. As formas de cartão
// aparecem só no passo de pagamento; a conferência delas é feita nos dados (script de
// conferência), então aqui não se exige a lista na tela inicial do PDV.
test('Petrópolis: contas na tela e PDV abrindo na loja certa', async ({ page }) => {
  test.setTimeout(90000)
  await login(page)

  await page.goto('/painel/contas')
  // Cartões de saldo e linha da tabela (parágrafos); o seletor do PIX do dia também
  // tem esses nomes dentro de <option>, que é sempre "hidden" para o Playwright.
  await expect(page.locator('p', { hasText: 'Conta Principal Petrópolis (PagBank)' }).first()).toBeVisible({ timeout: 25000 })
  await expect(page.locator('p', { hasText: 'Cartão Petrópolis (Stone)' }).first()).toBeVisible()
  await expect(page.locator('p', { hasText: 'Caixa Petrópolis' }).first()).toBeVisible()
  await expect(page.getByText('PIX do dia', { exact: false }).first()).toBeVisible()

  // O PIX do dia lista a conta principal como destino
  const opcoesPix = await page.locator('select[name="opcao_id"] option').allInnerTexts()
  expect(opcoesPix.some((t) => t.includes('Conta Principal Petrópolis (PagBank)'))).toBeTruthy()

  // Arquivadas ficam fora da lista por padrão, com link para mostrar.
  await page.goto('/painel/contas?aba=contas')
  await expect(page.locator('tr', { hasText: 'ARQUIVADA — PIX' })).toHaveCount(0)
  await expect(page.getByText('Mostrar arquivadas', { exact: false }).first()).toBeVisible()
  await page.goto('/painel/contas?aba=contas&arquivadas=1')
  await expect(page.locator('tr', { hasText: 'ARQUIVADA — PIX' }).first()).toBeVisible()
  await expect(page.getByText('Esconder arquivadas', { exact: false }).first()).toBeVisible()

  await page.goto('/painel/pdv')
  await expect(page.getByText('PDV', { exact: false }).first()).toBeVisible({ timeout: 40000 })
  await expect(page.getByRole('combobox', { name: 'Loja do PDV' })).toHaveValue(/e41aa9ea/)
})
