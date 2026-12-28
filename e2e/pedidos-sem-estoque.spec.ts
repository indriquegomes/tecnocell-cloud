import { test, expect } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import { login, carregarEnv } from './helpers'

const env = carregarEnv()

const supabase = createClient(
  env.NEXT_PUBLIC_SUPABASE_URL!,
  env.SUPABASE_SERVICE_ROLE_KEY!
)

// Item que não existe no catálogo — o PDV não acha nada e oferece anotar.
const ITEM = '__QA__ PELICULA INEXISTENTE 9987'

async function limpar() {
  await supabase.from('pedidos_sem_estoque').delete().ilike('item_nome', '__QA__%9987%')
}

test.describe('Pedidos que não temos', () => {
  test.beforeEach(async () => { await limpar() })
  test.afterAll(async () => { await limpar() })

  test('PDV anota item que não tem e a tela Estoque mostra (mesmo item soma)', async ({ page }) => {
    await login(page)
    await page.goto('/painel/pdv')
    await page.waitForLoadState('networkidle')

    // 1ª vez: botão na caixa de "Nenhum produto encontrado"
    const busca = page.locator('input[placeholder*="Buscar produto"]').first()
    await busca.click()
    await busca.fill(ITEM)
    const botao = page.locator('button', { hasText: 'Cliente pediu — não temos' }).first()
    await expect(botao).toBeVisible({ timeout: 10000 })
    await botao.click()

    await expect(page.locator('text=Item que o cliente pediu')).toBeVisible({ timeout: 5000 })
    await page.locator('input[placeholder*="modelo, cor, marca"]').fill('__QA__ teste automatico')
    await page.locator('button', { hasText: 'Anotar na lista' }).click()
    await expect(page.locator('text=Anotado:')).toBeVisible({ timeout: 10000 })
    await page.locator('button', { hasText: 'Fechar' }).last().click()

    // 2ª vez: o mesmo item soma no mesmo pedido (não duplica)
    await busca.click()
    await busca.fill(ITEM)
    await page.locator('button', { hasText: 'Cliente pediu — não temos' }).first().click()
    await page.locator('button', { hasText: 'Anotar na lista' }).click()
    await expect(page.locator('text=2ª vez que pedem')).toBeVisible({ timeout: 10000 })
    await page.locator('button', { hasText: 'Fechar' }).last().click()

    // Tela do Estoque lista e o total do item é 1 linha com vezes = 2
    await page.goto('/painel/estoque/pedidos-sem-estoque')
    await page.waitForLoadState('networkidle')
    await expect(page.locator('h2', { hasText: 'Pedidos que não temos' })).toBeVisible({ timeout: 10000 })

    const { data } = await supabase
      .from('pedidos_sem_estoque')
      .select('id,item_nome,vezes,quantidade,status,observacao')
      .ilike('item_nome', '__QA__%9987%')
    expect(data?.length).toBe(1)
    expect(data![0].vezes).toBe(2)
    expect(data![0].status).toBe('novo')
    expect(data![0].observacao).toBe('__QA__ teste automatico')
    await expect(page.locator('text=__QA__ PELICULA INEXISTENTE 9987').first()).toBeVisible()
  })
})
