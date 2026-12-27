// Lembrete mensal por DIA DO MÊS (dia_mes = 31 quer dizer "último dia do mês").
// Serve para o aviso de pagamento da meta, que é sempre no último dia do mês e não tem
// dia da semana fixo.
import assert from 'node:assert/strict'
import { pendentesDeHoje, ultimaDataDoMes, type Lembrete } from '@/lib/lembretes'

// Último dia do mês: em dezembro é 31, em novembro é 30, em fevereiro é 28.
assert.equal(ultimaDataDoMes('2026-12-31', 31), '2026-12-31')
assert.equal(ultimaDataDoMes('2026-12-27', 31), '2026-11-30', 'antes do último dia, vale o do mês anterior')
assert.equal(ultimaDataDoMes('2026-11-30', 31), '2026-11-30')
assert.equal(ultimaDataDoMes('2027-02-28', 31), '2027-02-28')
assert.equal(ultimaDataDoMes('2027-02-27', 31), '2027-01-31')
assert.equal(ultimaDataDoMes('2026-12-10', 5), '2026-12-05', 'dia 5 já passou: vale o deste mês')

const lembreteMeta: Lembrete = {
  id: 'meta-do-mes',
  titulo: 'Pagamento: Meta do mês',
  descricao: null,
  perfil_id: 'master',
  cargo_id: null,
  hora: '19:00:00',
  dias: [],
  ativo: true,
  tipo: 'pagamento',
  valor: null,
  chave_pix: null,
  dia_mes: 31,
  valor_auto: 'meta_do_mes',
}

// 31/12/2026 19:30 em São Paulo = 22:30 UTC — depois do horário, então aparece.
const depoisDaHora = pendentesDeHoje([lembreteMeta], [], 'master', null, new Date('2026-12-31T22:30:00Z'), true)
assert.equal(depoisDaHora.length, 1, 'no último dia do mês o aviso aparece')
assert.equal(depoisDaHora[0].tipo, 'pagamento')

// 31/12/2026 10:00 em São Paulo — antes do horário: ainda não é aviso, é agenda.
const antesDaHora = pendentesDeHoje([lembreteMeta], [], 'master', null, new Date('2026-12-31T13:00:00Z'), true)
assert.equal(antesDaHora.length, 0)

// 30/12/2026 19:30 — não é o dia: não aparece.
const diaErrado = pendentesDeHoje([lembreteMeta], [], 'master', null, new Date('2026-12-30T22:30:00Z'), true)
assert.equal(diaErrado.length, 0)

// Quem não é master não vê aviso de pagamento.
const naoMaster = pendentesDeHoje([lembreteMeta], [], 'outro', null, new Date('2026-12-31T22:30:00Z'), false)
assert.equal(naoMaster.length, 0)

// Marcar como feito naquele dia tira o aviso.
const feito = pendentesDeHoje([lembreteMeta], [{ lembrete_id: 'meta-do-mes', perfil_id: 'master', feito_em: '2026-12-31T22:35:00Z', data: '2026-12-31' }], 'master', null, new Date('2026-12-31T22:40:00Z'), true)
assert.equal(feito.length, 0)

console.log('lembrete-dia-mes: ok')
