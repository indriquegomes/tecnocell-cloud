import { test, expect } from '@playwright/test'
import { login } from './helpers'

// ABRE TODAS AS TELAS DO MENU como master e confere que nenhuma quebra.
//
// Pedido do dono em 29/12/2026: depois de mexer em chaves/contas, "testar e ligar todas as
// telas". É SÓ NAVEGAÇÃO (GET): não grava nada, pode rodar com as lojas operando.
//
// A lista é a do menu (components/Sidebar.tsx) — telas que o menu não mostra ficam de fora de
// propósito: se a rota não está no menu, ninguém chega nela clicando.
const TELAS: string[] = [
  '/painel',
  '/painel/meu-perfil',
  '/painel/chat',
  '/painel/pdv',
  '/painel/pdv/operacao',
  '/painel/vendas',
  '/painel/pedidos',
  '/painel/devolucoes',
  '/painel/painel-vendedor',
  '/painel/metas',
  '/painel/promocoes',
  '/painel/tabelas-preco',
  '/painel/produtos',
  '/painel/produtos/importar',
  '/painel/estoque',
  '/painel/estoque/historico',
  '/painel/trocas',
  '/painel/estoque/encomendas',
  '/painel/estoque/pedidos-sem-estoque',
  '/painel/depositos',
  '/painel/compras',
  '/painel/financeiro',
  '/painel/particular',
  '/painel/fiados',
  '/painel/vales-credito',
  '/painel/contas',
  '/painel/contas?aba=contas',
  '/painel/fechamento-mes',
  '/painel/pagamentos-recorrentes',
  '/painel/clientes',
  '/painel/clientes/importar',
  '/painel/lojas',
  '/painel/formas-pagamento',
  '/painel/maquinas-cartao',
  '/painel/categorias',
  '/painel/marcas',
  '/painel/clientes-app',
  '/painel/pedidos-app',
  '/painel/integracoes',
  '/painel/integracoes/lojas',
  '/painel/integracoes/mercado-livre/perguntas',
  '/painel/integracoes/mercado-livre/mensagens',
  '/painel/integracoes/produtos',
  '/painel/integracoes/pedidos',
  '/painel/integracoes/sincronizacoes',
  '/painel/integracoes/mensagens',
  '/painel/integracoes/financeiras',
  '/painel/integracoes/expedicao',
  '/painel/integracoes/drop-shipping',
  '/painel/relatorios',
  '/painel/saude',
  '/painel/contabilidade',
  '/painel/rh',
  '/painel/escala',
  '/painel/lembretes',
  '/painel/usuarios',
  '/painel/cargos',
  '/painel/configuracoes',
]

const ERRO_DE_TELA = /Application error|Unhandled Runtime Error|Internal Server Error|This page could not be found|client-side exception/i

test('todas as telas do menu abrem sem erro', async ({ page }) => {
  test.setTimeout(15 * 60 * 1000)
  await login(page)

  const quebradas: string[] = []
  for (const url of TELAS) {
    try {
      const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 })
      const status = resp?.status() ?? 0
      const corpo = await page.locator('body').innerText()
      const erro = ERRO_DE_TELA.test(corpo)
      const vazia = corpo.trim().length < 40
      if (status >= 400 || erro || vazia) {
        quebradas.push(`${url} (status ${status}${erro ? ', erro na tela' : ''}${vazia ? ', tela vazia' : ''})`)
        console.log(`✗ ${url} — status ${status}${erro ? ' · erro de servidor na tela' : ''}${vazia ? ' · tela vazia' : ''}`)
      } else {
        console.log(`ok ${url}`)
      }
    } catch (e) {
      quebradas.push(`${url} (${e instanceof Error ? e.message.split('\n')[0] : String(e)})`)
      console.log(`✗ ${url} — ${e instanceof Error ? e.message.split('\n')[0] : String(e)}`)
    }
  }

  console.log(`\ntelas abertas: ${TELAS.length - quebradas.length} de ${TELAS.length}`)
  expect(quebradas, 'telas com problema:\n' + quebradas.join('\n')).toEqual([])
})
