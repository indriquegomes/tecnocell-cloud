import { test, expect } from '@playwright/test'
import { login } from './helpers'

// E2E do F9 (Crediário — A Receber). NÃO quita nada: o teste só abre, filtra,
// seleciona e limpa. Quitar grava pagamento em dado real, então fica fora — o
// objetivo aqui é provar que a tela funciona depois de extrair o modal do
// PDVClient, não exercitar movimento de dinheiro.
test('F9 Crediário: abre, filtra, seleciona e limpa', async ({ page }) => {
  test.setTimeout(120_000)

  await login(page)
  await page.goto('/painel/pdv')
  await page.waitForLoadState('networkidle')

  // Abre o crediário pelo atalho (é assim que a equipe usa no balcão).
  await page.keyboard.press('F9')
  await expect(page.getByRole('heading', { name: /Crediário — A Receber/ })).toBeVisible({ timeout: 15000 })

  // Cards de resumo: só aparecem quando há fiado em aberto.
  await expect(page.getByText('Saldo devedor')).toBeVisible()

  // Filtro que não casa com nada → a tela avisa em vez de mostrar lista vazia.
  const filtro = page.getByPlaceholder(/Buscar por cliente ou código da venda/)
  await filtro.fill('zzzz-nao-existe-zzzz')
  await expect(page.getByText(/Nenhum resultado para o filtro/)).toBeVisible({ timeout: 10000 })

  // Limpa o filtro e a lista volta.
  await filtro.fill('')
  const linhas = page.locator('table tbody input[type="checkbox"]')
  await expect(linhas.first()).toBeVisible({ timeout: 15000 })

  // Seleciona a primeira nota → barra azul de quitação aparece com a contagem.
  await linhas.first().check()
  await expect(page.getByText(/1 nota selecionada/)).toBeVisible({ timeout: 10000 })

  // "Limpar" na barra azul desfaz a seleção (a barra some).
  await page.getByRole('button', { name: 'Limpar' }).last().click()
  await expect(page.getByText(/1 nota selecionada/)).toHaveCount(0, { timeout: 10000 })

  // Fecha e volta pro PDV.
  await page.getByRole('button', { name: '✕' }).first().click()
  await expect(page.getByRole('heading', { name: /Crediário — A Receber/ })).toHaveCount(0, { timeout: 10000 })
})
