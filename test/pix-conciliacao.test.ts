import { test } from 'node:test'
import assert from 'node:assert/strict'
import { aplicarEstornosPix, vendasIntegralmenteDevolvidas, resumirEstornosPix, estornosPixPorDiaDaVenda } from '../lib/devolucoes-caixa.ts'
import { diaConfiavel } from '../lib/pix-saida.ts'
import { pixSemComprovante, pixDosClientesNoTurno } from '../lib/pix-pendentes.ts'

test('Pix devolvido zera líquido do turno sem alterar dinheiro e conserva histórico', () => {
  const original = { PIX: 135, Dinheiro: 70 }
  const r = aplicarEstornosPix(205, original, { pix: 135, dinheiro: 70 }, 135)
  assert.equal(r.totalVendas, 70)
  assert.equal(r.porTipo.pix, 0)
  assert.equal(r.porTipo.dinheiro, 70)
  assert.equal(r.porForma['Estorno PIX'], -135)
  assert.equal(original.PIX, 135)
})

test('estorno de venda de outro turno pode deixar Pix negativo, sem mexer na gaveta', () => {
  assert.equal(aplicarEstornosPix(0, {}, { dinheiro: 0 }, 135).porTipo.pix, -135)
})

test('alerta ignora integral/cancelada antes de casar comprovantes; parcial permanece', () => {
  const integrais = vendasIntegralmenteDevolvidas(
    [{ venda_id: 'integral', produto_id: 'a', quantidade: 2 }, { venda_id: 'parcial', produto_id: 'a', quantidade: 2 }],
    [{ venda_id: 'integral', produto_id: 'a', quantidade: 1 }, { venda_id: 'integral', produto_id: 'a', quantidade: 1 }, { venda_id: 'parcial', produto_id: 'a', quantidade: 1 }],
  )
  const pix = ['integral','parcial','cancelada'].map(id => ({id, cliente:null, valor:135, hora:'hoje', status: id === 'cancelada' ? 'cancelada' : 'concluida', devolvidaIntegral:integrais.has(id)}))
  assert.deepEqual(pixSemComprovante(pix, [], []).map(p=>p.id), ['parcial'])
  assert.deepEqual(pixSemComprovante(pix, [], [{valor:135}]), [])
})

test('resumo usa parcelas reais do reembolso; não confunde abate de fiado ou dinheiro com Pix', () => {
  assert.equal(resumirEstornosPix([
    { venda_id:'a', valor_total:135, tipo_credito:'misto', reembolsos:[{tipo:'pix',valor:35},{tipo:'dinheiro',valor:20}], abate_fiado:80 },
    { venda_id:'b', valor_total:50, tipo_credito:'pix', reembolsos:[], abate_fiado:50 },
  ]), 35)
})

test('estorno de venda de OUTRO dia não desconta o PIX do dia (sai da reserva do PagBank)', () => {
  // Caso de 30/11/2026: venda de 28/11 devolvida em 30/11, R$ 51,00.
  const r = estornosPixPorDiaDaVenda(
    [
      { venda_id: 'venda-28', valor_total: 51, tipo_credito: 'pix', reembolsos: [{ tipo: 'pix', valor: 51 }], diaDevolucao: '2026-11-30' },
      { venda_id: 'venda-30', valor_total: 40, tipo_credito: 'pix', reembolsos: [{ tipo: 'pix', valor: 40 }], diaDevolucao: '2026-11-30' },
    ],
    new Map([['venda-28', '2026-11-28'], ['venda-30', '2026-11-30']]),
  )
  assert.equal(r.outroDia, 51, 'venda de 28/11 → reserva, não desconta')
  assert.equal(r.doDia, 40, 'venda do próprio dia → desconta como sempre')
})

test('sem data da venda o estorno continua descontando (conservador)', () => {
  const r = estornosPixPorDiaDaVenda(
    [{ venda_id: 'sem-data', valor_total: 51, tipo_credito: 'pix', reembolsos: [{ tipo: 'pix', valor: 51 }], diaDevolucao: '2026-11-30' }],
    new Map([['sem-data', null]]),
  )
  assert.equal(r.doDia, 51)
  assert.equal(r.outroDia, 0)
})

test('data absurda lida pela IA volta para o dia do envio', () => {
  // Caso real: comprovante de 28/11 lido como 20/01/2026 — o robô procurou a conta
  // na janela de janeiro, não achou e o PIX ficou sem par com a conta paga esperando.
  assert.deepEqual(diaConfiavel('2026-01-20', '2026-11-28'), { dia: '2026-11-28', estimado: true })
  // data no futuro também não vale
  assert.equal(diaConfiavel('2026-12-30', '2026-12-02').estimado, true)
})

test('data coerente com o envio é respeitada', () => {
  assert.deepEqual(diaConfiavel('2026-12-01', '2026-12-02'), { dia: '2026-12-01', estimado: false })
  assert.deepEqual(diaConfiavel('2026-11-28', '2026-12-02'), { dia: '2026-11-28', estimado: false })
  // sem data: usa o envio e marca estimado
  assert.deepEqual(diaConfiavel(null, '2026-12-02'), { dia: '2026-12-02', estimado: true })
})

test('PIX do dia: o fiado quitado em PIX entra no total que se compara com os comprovantes', () => {
  // Teresópolis 19/12/2026: PIX das vendas R$ 934,00 + fiado recebido em PIX R$ 5.196,00.
  // Comparar só o PIX das vendas acusava R$ 6.779,00 de "comprovante a mais" quando a
  // diferença real era R$ 1.583,00.
  const pixDasVendas = 934
  const fiadoPix = 5196
  const comprovantes = 7713
  assert.equal(pixDosClientesNoTurno(pixDasVendas, fiadoPix), 6130)
  assert.equal(Math.round((comprovantes - pixDosClientesNoTurno(pixDasVendas, fiadoPix)) * 100) / 100, 1583)
  assert.equal(pixDosClientesNoTurno(pixDasVendas, 0), 934, 'sem fiado em PIX o total é o das vendas')
  assert.equal(pixDosClientesNoTurno(0, 0), 0)
})