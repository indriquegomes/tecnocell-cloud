import { test, expect } from '@playwright/test'
import { login } from './helpers'

// Conferência do cartão "PIX do dia" na tela Contas (o dono troca a chave que o bot
// manda). Só abre e confere que o cartão existe, com um seletor por loja.
test('Contas mostra o cartão PIX do dia com seletor por loja', async ({ page }) => {
  await login(page)
  await page.goto('/painel/contas')

  await expect(page.getByText('PIX do dia', { exact: false }).first()).toBeVisible({ timeout: 20000 })

  // Um formulário por loja, cada um com o seletor de destino.
  const formularios = page.locator('form:has(select[name="opcao_id"])')
  await expect(formularios).toHaveCount(2)
  await expect(formularios.nth(0).getByText('Petrópolis', { exact: true })).toBeVisible()
  await expect(formularios.nth(1).getByText('Teresópolis', { exact: true })).toBeVisible()

  // Cada seletor tem a opção de voltar ao padrão e pelo menos uma opção de destino.
  for (const form of await formularios.all()) {
    const select = form.locator('select[name="opcao_id"]')
    await expect(select).toBeVisible()
    const opcoes = await select.locator('option').count()
    expect(opcoes).toBeGreaterThan(1)
  }

  const texto = await page.locator('body').innerText()
  console.log('--- TRECHO PIX DO DIA ---\n' + texto.split('\n').filter((l) => /PIX do dia|Valendo agora|Nada escolhido/i.test(l)).slice(0, 6).join('\n'))
})
