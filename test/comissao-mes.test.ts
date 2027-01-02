// Trava a conta de META e COMISSÃO do mês (lib/comissao-calculo.ts).
// Se alguém mudar a fórmula sem querer — percentual, base, divisão do time, faixa — o
// teste quebra. Os números são os de dezembro/2026 em Petrópolis, conferidos com o dono.
import assert from 'node:assert/strict'
import { datasDePagamento, linhasDoMes, type Metas } from '@/lib/comissao-calculo'

const PET = 'loja-petropolis'
const TERE = 'loja-teresopolis'

const metas: Metas = {
  percentuais: { granada: 0.001, esmeralda: 0.003, diamante: 0.005, joalheria: 0.01 },
  lojas: {
    [PET]: { granada: 250000, esmeralda: 270000, diamante: 295000, joalheria: 320000 },
  },
}

const time = {
  [PET]: ['Brunna Furtado Gonçalves', 'Maria Eduarda Kappler da Silva', 'Mariana Vila Real Castelli', 'Isabella Beatriz Ferreira de Assumpcao'],
  [TERE]: ['Leticia de Oliveira Amaro', 'Rodrigo Carvalho de Rezende Junior', 'Vitória Ranyelle de Paiva Silva'],
}

const lojaDoDeposito = new Map<string, string | null>([
  ['dep-pet', PET],
  ['dep-tere', TERE],
])

const base = {
  lojas: [{ id: PET, nome: 'Petrópolis' }, { id: TERE, nome: 'Teresópolis' }],
  metas,
  time,
  comissaoFracao: 0.005,
  lojaDoDeposito,
  vendas: [{ id: 'v1', total: 254457.6, deposito_id: 'dep-pet' }, { id: 'v2', total: 199518.81, deposito_id: 'dep-tere' }],
  devolucoes: [{ venda_id: 'v1', valor_total: 52771.11 }, { venda_id: 'v2', valor_total: 44295.46 }],
  lancados: [],
}

const linhas = linhasDoMes(base)

// Teresópolis não tem escada no mês: fica fora da conta.
assert.equal(linhas.length, 1, 'só a loja com escada entra')
const pet = linhas[0]
assert.equal(pet.loja.id, PET)

// Faixa batida e prêmio: granada (0,1% de 250.000 = 250,00), dividido por 4.
assert.equal(pet.batida?.[0], 'Granada')
assert.equal(pet.proxima?.[0], 'Esmeralda')
assert.equal(pet.valorMeta, 250)
assert.equal(pet.metaCada, 62.5)

// Comissão: 0,5% de (254.457,60 − 52.771,11 = 201.686,49) = 1.008,43, dividido por 4.
assert.equal(Math.round(pet.valorComissao * 100) / 100, 1008.43)
assert.equal(pet.comissaoCada, 252.11)

// Devolução de venda de OUTRO mês (venda fora do mapa do mês) não desconta a comissão.
const semOutroMes = linhasDoMes({ ...base, devolucoes: [...base.devolucoes, { venda_id: 'venda-de-novembro', valor_total: 999999 }] })
assert.equal(semOutroMes[0].valorComissao, pet.valorComissao)

// Sem bater a primeira faixa: zero de prêmio, mas a comissão continua valendo.
const semFaixa = linhasDoMes({ ...base, vendas: [{ id: 'v1', total: 249999.99, deposito_id: 'dep-pet' }], devolucoes: [] })
assert.equal(semFaixa[0].batida, null)
assert.equal(semFaixa[0].valorMeta, 0)
assert.equal(semFaixa[0].metaCada, 0)
assert.equal(Math.round(semFaixa[0].valorComissao * 100) / 100, 1250)

// Batendo diamante: 0,5% de 295.000 = 1.475,00.
const emDiamante = linhasDoMes({ ...base, vendas: [{ id: 'v1', total: 295000, deposito_id: 'dep-pet' }], devolucoes: [] })
assert.equal(emDiamante[0].batida?.[0], 'Diamante')
assert.equal(emDiamante[0].valorMeta, 1475)

// Datas: a META vence no dia 5 do mês seguinte (ou no último dia útil antes dele) e a
// COMISSÃO no dia 20 do mês seguinte (ou no dia útil anterior, nunca domingo). As duas
// são despesa do mês da meta — ver o comentário de datasDePagamento.
const dez = datasDePagamento('2026-12', '2027-01')
assert.equal(dez.meta, '2027-01-05', 'meta de dezembro vence em 05/01')
assert.equal(dez.dia20, '2027-01-20')
const fev = datasDePagamento('2027-01', '2027-02')
assert.equal(fev.meta, '2027-02-05', 'meta de janeiro vence em 05/02')
// 05/07/2026 é domingo: a meta tem que vencer no sábado anterior, nunca no domingo.
const jul = datasDePagamento('2026-06', '2026-07')
assert.ok(!jul.meta.endsWith('-05'), 'dia 5 caindo em domingo anda para trás')
assert.equal(new Date(`${jul.meta}T12:00:00Z`).getUTCDay(), 6, 'vence no sábado')
const nov = datasDePagamento('2026-11', '2026-12')
assert.equal(nov.meta, '2026-12-05')
assert.ok(!nov.dia20.endsWith('-22'), 'dia 20 não pode cair em domingo')

console.log('comissao-mes: ok')
