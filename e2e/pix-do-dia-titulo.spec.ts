import { test, expect } from '@playwright/test'
import { login } from './helpers'

// O botão "PIX do dia para esta conta" só aparece em conta a pagar pendente com
// fornecedor cadastrado: é o caminho para o dinheiro do dia abater aquela nota.
test('Financeiro: botão de PIX do dia na conta a pagar pendente', async ({ page }) => {
  test.setTimeout(90000)
  await login(page)
  await page.goto('/painel/financeiro?tipo=pagar&status=pendente')
  const botao = page.getByRole('button', { name: 'PIX do dia para esta conta' }).first()
  await expect(botao).toBeVisible({ timeout: 30000 })
  const total = await page.getByRole('button', { name: 'PIX do dia para esta conta' }).count()
  console.log(`botões de PIX do dia na lista de A Pagar: ${total}`)
})
