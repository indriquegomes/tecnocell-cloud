// Teste do que o bot fala e do que ele cala. Roda: node --test bot-whatsapp/lib/respostas.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { regraPara, normaliza, textoPix, textoEntregas, textoHorario, dentroDoHorario, escolheConta } from './respostas.mjs'

test('normaliza tira acento e caixa', () => {
  assert.equal(normaliza('Qual é o PIX?'), 'qual e o pix?')
})

test('reconhece pergunta de PIX', () => {
  for (const t of [
    'qual o pix?',
    'manda o pix',
    'Qual é o PIX do dia',
    'qual a chave pix?',
    'chave pix pra pagar',
    'me passa o qr code do pix',
    'qrcode',
    'QR Code',
  ]) assert.equal(regraPara(t)?.nome, 'pix', t)
})

test('não confunde outro assunto com PIX: silêncio', () => {
  for (const t of [
    'oi',
    'bom dia',
    'quanto custa a tela do g20?',
    'tem bateria do moto g54?',
    'chave do cofre',
    'pixote', // palavra que só contém "pix" não conta
    '',
  ]) assert.equal(regraPara(t), null, t)
})

test('resposta com chave e titular', () => {
  const r = textoPix({ chave: '67.262.680/0001-92', titular: 'STOR ONE LTDA' })
  assert.match(r, /67\.262\.680\/0001-92/)
  assert.match(r, /Titular: STOR ONE LTDA/)
  assert.match(r, /comprovante/)
})

test('resposta sem titular não inventa linha', () => {
  const r = textoPix({ chave: 'pix@loja.com', titular: null })
  assert.match(r, /pix@loja\.com/)
  assert.doesNotMatch(r, /Titular/)
})

test('escolhe a conta com chave da loja e ignora conta sem chave', () => {
  const e = escolheConta([
    { nome: 'PagBank Petrópolis', chave_pix: '11.111.111/0001-11', titular: 'X' },
    { nome: 'Caixa', chave_pix: null },
  ])
  assert.equal(e.conta.nome, 'PagBank Petrópolis')
  assert.equal(e.total, 1)
})

test('conta ARQUIVADA nunca ganha de conta viva', () => {
  // ordem alfabética pura poria "ARQUIVADA ..." na frente — o nome é conta morta
  const e = escolheConta([
    { nome: 'ARQUIVADA — PagBank Teresópolis', chave_pix: '69.719.272/0001-42', titular: 'A' },
    { nome: 'PagBank Teresópolis', chave_pix: '99.999.999/0001-99', titular: 'B' },
  ])
  assert.equal(e.conta.nome, 'PagBank Teresópolis')
  assert.equal(e.total, 2) // avisa que tem duas com chave
})

test('sem chave cadastrada em nenhuma conta devolve null (bot cala)', () => {
  assert.equal(escolheConta([{ nome: 'X', chave_pix: null }]), null)
  assert.equal(escolheConta([]), null)
  assert.equal(escolheConta(undefined), null)
})

test('conta desativada no app perde para a conta ativa', () => {
  const e = escolheConta([
    { nome: 'ARQUIVADA — PagBank Teresópolis', chave_pix: '69.719.272/0001-42', ativa: false },
    { nome: 'PagBank Teresópolis', chave_pix: '99.999.999/0001-99', ativa: true },
  ])
  assert.equal(e.conta.nome, 'PagBank Teresópolis')
  assert.equal(e.inativa, false)
})

test('só conta desativada com chave: usa mesmo assim, mas avisa (inativa true)', () => {
  const e = escolheConta([{ nome: 'ARQUIVADA — PagBank Teresópolis', chave_pix: '69.719.272/0001-42', ativa: false }])
  assert.equal(e.conta.nome, 'ARQUIVADA — PagBank Teresópolis')
  assert.equal(e.inativa, true)
})

test('pergunta de entrega cai na regra de entrega, não no PIX', () => {
  for (const t of ['horario de entrega', 'que horas me entrega?', 'tem entrega hoje?', 'qual a logistica?', 'frete', 'manda de motoboy?']) {
    assert.equal(regraPara(t)?.nome, 'entrega', t)
  }
  assert.equal(regraPara('qual o pix?')?.nome, 'pix')
  assert.equal(regraPara('vcs abrem que horas?')?.nome, 'horario', 'horário da loja, não entrega')
})

test('horário da loja: que horas, horário, funciona, abre, está aberto', () => {
  for (const t of [
    'que horas',
    'que horas voces abrem?',
    'qual o horario de funcionamento',
    'horario da loja',
    'voces funcionam no sabado?',
    'abre hoje?',
    'fecha que horas',
    'ta aberto agora?',
    'loja aberta amanha?',
    'qual o expediente de voces',
  ]) assert.equal(regraPara(t)?.nome, 'horario', t)
  // pergunta de entrega não é roubada pelo horário da loja
  assert.equal(regraPara('que horas passa a entrega?')?.nome, 'entrega')
  assert.equal(regraPara('que horas chega?')?.nome, 'entrega')
})

test('texto do horário de funcionamento usa o padrão da casa', () => {
  const r = textoHorario(null)
  assert.match(r, /HORÁRIO DE FUNCIONAMENTO/)
  assert.match(r, /Segunda a Sexta: 08h às 19h/)
  assert.match(r, /Sábado: 08h às 17h/)
  assert.match(r, /Domingo: fechado/)
  const mudado = textoHorario({ semana: '09h às 18h', sabado: '09h às 13h', domingo: 'fechado' })
  assert.match(mudado, /Segunda a Sexta: 09h às 18h/)
})

test('entrega: entende o jeito que o cliente fala', () => {
  for (const t of [
    'voces entregam em guapimirim?',
    'faz entrega no centro?',
    'qual horario de voces entregam',
    'voce entrega aqui?',
    'quando passa aqui?',
    'que horas passa na cidade?',
    'que horas chega?',
    'quando chega minha entrega',
    'voces vao ate itaipava?',
    'leva ate meu bairro?',
    'tem frete gratis?',
    'tem motoboy?',
    'qual a rota de entrega?',
    'passa aqui hoje?',
    'entrega e gratis?',
    'qual a logistica de voces?',
  ]) assert.equal(regraPara(t)?.nome, 'entrega', t)
})

test('entrega: verbo auxiliar e o pedido como sujeito também casam', () => {
  // "vocês vão passar" e "meu pedido chega" não casavam: o verbo auxiliar ficava
  // entre o sujeito e o verbo, e o sujeito era o pedido, não a loja.
  for (const t of [
    'voces vao passar hoje?',
    'voces vao entregar amanha?',
    'vai passar aqui hoje?',
    'meu pedido chega hoje?',
    'a encomenda sai hoje?',
  ]) assert.equal(regraPara(t)?.nome, 'entrega', t)
})

test('horário: dia e hora em qualquer ordem', () => {
  for (const t of [
    'abre no domingo?',
    'domingo abre?',
    'sabado funciona?',
    'voces atendem hoje?',
    'atendem no domingo?',
    'tão atendendo?',
    'aberto agora?',
    'abrem as 8?',
    'fecham as 18?',
    'posso retirar hoje?',
    'tem como eu ir hoje?',
    'retirada na loja hoje?',
  ]) assert.equal(regraPara(t)?.nome, 'horario', t)
  // não virou regra de qualquer coisa: assunto de produto continua em silêncio
  for (const t of ['quanto custa iphone 13?', 'voces tem pelicula?', 'aceita cartao?', 'oi']) {
    assert.equal(regraPara(t), null, t)
  }
})

test('entrega: não responde o que não é entrega', () => {
  for (const t of [
    'qual o endereco da loja',
    'vcs abrem que horas',
    'quanto custa a tela do g20',
    'quero 1 tela',
    'me passa o pix',
    'tem garantia?',
    'oi',
  ]) assert.notEqual(regraPara(t)?.nome, 'entrega', t)
})

test('texto de entrega junta as zonas do dia, com traço entre as horas', () => {
  const r = textoEntregas({
    zonas: [
      { key: 'cidade', label: 'Cidade', semana: '10h, 13h, 15h, 17h', sabado: '10h, 12h, 14h' },
      { key: 'interior', label: 'Interior', semana: '10h, 15h', sabado: '10h' },
      { key: 'guapimirim', label: 'Guapimirim', semana: '12h', sabado: '12h' },
    ],
  })
  assert.match(r, /HORÁRIO DE ENTREGAS/)
  assert.match(r, /Segunda a Sexta-feira/)
  assert.match(r, /Cidade: 10h - 13h - 15h - 17h/)
  assert.match(r, /Sábado/)
  assert.match(r, /Interior: 10h/)
  assert.match(r, /Guapimirim: 12h/)
  // dia sem horário não vira linha solta
  const soSemana = textoEntregas({ zonas: [{ key: 'cidade', label: 'Cidade', semana: '10h', sabado: '' }] })
  assert.doesNotMatch(soSemana, /Sábado/)
})

test('loja sem horário de entrega cadastrado: silêncio (null)', () => {
  assert.equal(textoEntregas(null), null)
  assert.equal(textoEntregas({}), null)
  assert.equal(textoEntregas({ zonas: [] }), null)
  assert.equal(textoEntregas({ zonas: [{ key: 'x', label: 'X', semana: '', sabado: '  ' }] }), null)
})

test('janela de funcionamento: Seg-Sex 08-19, Sáb 08-17, Dom fechado', () => {
  const h = { semana: '08h às 19h', sabado: '08h às 17h', domingo: 'fechado' }
  // segunda (1) às 09:00 = 540 min -> aberto
  assert.equal(dentroDoHorario(h, 1, 9 * 60), true)
  // 07:59 fechado, 08:00 aberto, 18:59 aberto, 19:00 fechado
  assert.equal(dentroDoHorario(h, 1, 7 * 60 + 59), false)
  assert.equal(dentroDoHorario(h, 1, 8 * 60), true)
  assert.equal(dentroDoHorario(h, 1, 18 * 60 + 59), true)
  assert.equal(dentroDoHorario(h, 1, 19 * 60), false)
  // sábado (6) 08-17
  assert.equal(dentroDoHorario(h, 6, 17 * 60 + 30), false)
  assert.equal(dentroDoHorario(h, 6, 10 * 60), true)
  // domingo (0) fechado o dia todo
  assert.equal(dentroDoHorario(h, 0, 10 * 60), false)
  // sem cadastro usa o padrão da casa
  assert.equal(dentroDoHorario(null, 1, 9 * 60), true)
})
