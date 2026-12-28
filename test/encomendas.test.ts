// Trava as regras da encomenda: carência de 30 dias, arquivamento sem apagar, destino do
// sinal e o texto que vai para o cliente quando a peça não vem do fornecedor.
import assert from 'node:assert/strict'
import {
  DIAS_CARENCIA,
  diasParaArquivar,
  estaArquivada,
  podeArquivar,
  sinalDestinoValido,
  textoAvisoCancelamento,
} from '@/lib/encomendas'

// Carência: 30 dias contados da entrega (ou da chegada, se ainda não entregou).
assert.equal(DIAS_CARENCIA, 30)
assert.equal(diasParaArquivar({ chegou_em: '2026-12-01T10:00:00Z' }, '2026-12-01'), 30)
assert.equal(diasParaArquivar({ chegou_em: '2026-12-01T10:00:00Z' }, '2026-12-31'), 0)
assert.equal(diasParaArquivar({ chegou_em: '2026-11-01T10:00:00Z' }, '2026-12-31'), -30)
// Entregue manda mais que chegou: a contagem recomeça na entrega.
assert.equal(diasParaArquivar({ chegou_em: '2026-11-01T10:00:00Z', entregue_em: '2026-12-20T10:00:00Z' }, '2026-12-31'), 19)
assert.equal(diasParaArquivar({}, '2026-12-31'), null, 'sem data não dá para arquivar')

// Arquivada é fora das telas; não é apagada.
assert.equal(estaArquivada('arquivada', null), true)
assert.equal(estaArquivada('entregue', '2026-12-31T00:00:00Z'), true)
assert.equal(estaArquivada('entregue', null), false)

// 28/12/2026: chegou há mais de 30 dias e o cliente não veio → sai das telas, MESMO com
// sinal. Sinal só é dívida em encomenda cancelada; chegou/entregou, o sinal é abatido.
assert.equal(podeArquivar({ status: 'aprovada', chegou_em: '2026-11-01T10:00:00Z' }, '2026-12-31'), true)
assert.equal(podeArquivar({ status: 'aprovada', chegou_em: '2026-12-20T10:00:00Z' }, '2026-12-31'), false)
assert.equal(podeArquivar({ status: 'entregue', chegou_em: '2026-11-01T10:00:00Z', entregue_em: '2026-11-10T10:00:00Z' }, '2026-12-31'), true)
assert.equal(podeArquivar({ status: 'entregue', chegou_em: '2026-11-01T10:00:00Z', arquivada_em: '2026-12-01T10:00:00Z' }, '2026-12-31'), false, 'arquivada não arquiva de novo')

// Destino do sinal: só as quatro respostas conhecidas. Devolver em espécie não existe.
assert.equal(sinalDestinoValido('devolver_pix'), true)
assert.equal(sinalDestinoValido('credito'), true)
assert.equal(sinalDestinoValido('esperar'), true)
assert.equal(sinalDestinoValido('sem_sinal'), true)
assert.equal(sinalDestinoValido('dinheiro'), false)
assert.equal(sinalDestinoValido(null), false)

// Texto do cliente: sem prometer data (encomenda não tem dia fixo) e com o valor do sinal.
const comSinal = textoAvisoCancelamento({ pessoa_nome: 'Maria Eduarda Kappler da Silva', item_nome: 'TELA POCO X6', sinal: 50 }).replace(/\u00a0/g, ' ')
assert.ok(comSinal.includes('Maria,'), 'chama o cliente pelo primeiro nome')
assert.ok(comSinal.includes('TELA POCO X6'))
assert.ok(comSinal.includes('não tinha essa peça'))
assert.ok(comSinal.includes('R$ 50,00'), 'diz o valor do sinal')
assert.ok(comSinal.includes('PIX'), 'diz que devolução é por PIX')
assert.ok(!/dia \d{1,2}\/\d{1,2}/.test(comSinal), 'não promete data de encomenda')

const semSinal = textoAvisoCancelamento({ pessoa_nome: 'Brunna Furtado Gonçalves', item_nome: 'PELÍCULA', sinal: 0 })
assert.ok(!semSinal.includes('R$'), 'sem sinal não fala em dinheiro')

console.log('encomendas: ok')
