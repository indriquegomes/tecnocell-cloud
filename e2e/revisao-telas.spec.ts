import { test, expect } from '@playwright/test'
import { login } from './helpers'

// Revisão das telas mexidas: nenhuma pode abrir com erro depois das mudanças de
// conta, forma de pagamento e PIX do dia.
const TELAS: { url: string; espera: string }[] = [
  { url: '/painel/contas', espera: 'PIX do dia' },
  { url: '/painel/contas?aba=contas', espera: 'Mostrar arquivadas' },
  { url: '/painel/contas?aba=contas&arquivadas=1', espera: 'Esconder arquivadas' },
  { url: '/painel/devolucoes', espera: 'Devolu' },
  { url: '/painel/financeiro?tipo=pagar&status=pendente', espera: 'PIX do dia para esta conta' },
  { url: '/painel/maquinas-cartao', espera: 'Outras bandeiras' },
  { url: '/painel/pdv', espera: 'Loja ativa' },
  { url: '/painel/configuracoes', espera: 'Horários de entrega' },
]

test('telas mexidas abrem sem erro', async ({ page }) => {
  test.setTimeout(180000)
  await login(page)
  for (const { url, espera } of TELAS) {
    const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 })
    expect(resp?.status(), `status de ${url}`).toBeLessThan(400)
    await expect(page.getByText(espera, { exact: false }).first(), `texto em ${url}`).toBeVisible({ timeout: 30000 })
    const corpo = await page.locator('body').innerText()
    expect(corpo, `erro de servidor em ${url}`).not.toMatch(/Application error|Unhandled Runtime Error|Internal Server Error/i)
    console.log(`ok ${url}`)
  }
})
