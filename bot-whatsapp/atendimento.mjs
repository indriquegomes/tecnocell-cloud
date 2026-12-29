// Bot de atendimento do WhatsApp — uma resposta por assunto, definida em
// lib/respostas.mjs. Hoje só responde PIX; qualquer outro assunto fica em
// SILÊNCIO (quem responde é a equipe). Sem IA, sem busca de produto, sem banco
// local: o trabalho aqui é segurar a sessão do WhatsApp e entregar a resposta.
//
// Rodar à mão:  node bot-whatsapp/atendimento.mjs
// Parear do zero: node bot-whatsapp/atendimento.mjs --parear   (apaga a credencial e gera QR)
// Situação:     node bot-whatsapp/status.mjs
// No PC da loja quem sobe é o PM2 (ecosystem.config.cjs).
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { pathToFileURL } from 'node:url'
import makeWASocket, { useMultiFileAuthState, fetchLatestBaileysVersion, Browsers } from '@whiskeysockets/baileys'
import { pino } from 'pino'
import QRCode from 'qrcode'
import { createClient } from '@supabase/supabase-js'
import { env, RAIZ_REPO } from '../bot/lib/env.mjs'
import { regraPara, REGRAS, dentroDoHorario, horarioDaLojaConfig } from './lib/respostas.mjs'

// Loja que este processo atende (BOT_WHATSAPP_LOJA). O id é o mesmo das lojas do
// app — é ele que casa a conta bancária certa em contas.loja_id.
const LOJAS = {
  petropolis: { slug: 'petropolis', nome: 'Petrópolis', id: 'e41aa9ea-820d-44d2-a04a-2e4efc8b0946' },
  teresopolis: { slug: 'teresopolis', nome: 'Teresópolis', id: '81791d01-dc4a-485c-bbb8-f2b4cda6731c' },
}
const SLUG = (process.env.BOT_WHATSAPP_LOJA || 'petropolis').toLowerCase()
const LOJA = LOJAS[SLUG] || LOJAS.petropolis
const DIR = path.join(RAIZ_REPO, 'bot-whatsapp', 'data')
const PASTA_AUTH = path.join(DIR, `auth_${SLUG}`)
const ARQ_QR = path.join(DIR, `qr_${SLUG}.png`)
const ARQ_PAGINA = path.join(DIR, `QR-bot-${SLUG}.html`)
const ARQ_HEARTBEAT = path.join(DIR, `heartbeat_${SLUG}.txt`)
const ARQ_ALERTA = path.join(DIR, `ALERTA-${SLUG}.txt`)
const ARQ_LOCK = path.join(DIR, `bot-${SLUG}.lock`)
// Histórico das quedas de conexão em uma linha JSON cada (para medir intervalo,
// duração da sessão e o que o bot estava fazendo na hora sem abrir o log do PM2).
const ARQ_QUEDAS = path.join(DIR, `quedas_${SLUG}.jsonl`)
// O que o Baileys sabe da queda (erro de websocket, retry, decriptação) não aparece
// com o logger mudo: vai para arquivo, senão a investigação só tem o nosso lado.
const ARQ_BAILEYS_LOG = path.join(DIR, `baileys_${SLUG}.log`)

// QR público. Quem está na loja precisa escanear e o dono nem sempre está lá; manda
// print por WhatsApp quase nunca dá tempo, porque cada código vale ~20 s. Então o bot
// publica o QR num bucket público do Supabase e uma págininha que se atualiza sozinha,
// num caminho com segredo aleatório: o link inteiro é a senha, quem não tem o link não
// acha o arquivo. O segredo fica no disco para o link não mudar a cada reinício.
const ARQ_QR_SEGREDO = path.join(DIR, `qr_publico_${SLUG}.txt`)
const BUCKET_QR = 'bot-qr'

// Número que DEVE estar logado nesta loja (BOT_WHATSAPP_NUMERO no ecosystem). É a
// trava que impede o bot de Teresópolis atender sendo Petrópolis: número errado,
// chave errada e venda creditada na loja errada. Vazio = não confere.
const NUMERO_ESPERADO = (process.env.BOT_WHATSAPP_NUMERO || '').replace(/\D/g, '')

// O log do Baileys é só para investigar queda: guarda o arquivo atual e começa outro
// quando passa de 5 MB, senão em uma semana vira um arquivo gigante no disco.
try {
  if (fs.statSync(ARQ_BAILEYS_LOG).size > 5 * 1024 * 1024) fs.renameSync(ARQ_BAILEYS_LOG, `${ARQ_BAILEYS_LOG}.1`)
} catch { /* arquivo ainda não existe */ }

const logger = pino(
  { level: process.env.BOT_WHATSAPP_LOG_BAILEYS || 'warn', base: undefined },
  fs.createWriteStream(ARQ_BAILEYS_LOG, { flags: 'a' }),
)

// Hora em toda linha: sem isso não dava para dizer QUANDO a conexão caiu — o log do
// PM2 não tem carimbo e as quedas ficavam sem data, o que trava a investigação.
// Também conta as falhas de decriptação do libsignal (MessageCounterError / "Failed
// to decrypt"): é o sintoma de sessão fora de sincronia antes do 500 aparecer.
const falhasDecript = []
for (const nivel of ['log', 'error', 'warn']) {
  const original = console[nivel].bind(console)
  console[nivel] = (...args) => {
    const texto = args.map((a) => (typeof a === 'string' ? a : (a?.message ?? ''))).join(' ')
    if (/MessageCounterError|Failed to decrypt/.test(texto)) {
      falhasDecript.push(Date.now())
      while (falhasDecript.length > 200) falhasDecript.shift()
    }
    original(new Date().toISOString(), ...args)
  }
}
// De 5 em 5 minutos: se a sessão estiver perdendo mensagem para decriptar, avisa.
setInterval(() => {
  const corte = Date.now() - 5 * 60 * 1000
  const recentes = falhasDecript.filter((t) => t >= corte).length
  if (recentes > 0) console.error(`[atend] ${recentes} mensagem(ns) não decifrada(s) nos últimos 5 min (MessageCounterError) — sessão fora de sincronia`)
}, 5 * 60 * 1000).unref?.()

// Rede de segurança: nada de erro solto derrubar o processo (cair = sessão sai de
// sincronia e precisa de QR de novo).
process.on('unhandledRejection', (e) => console.error('[atend] rejeicao nao tratada:', e))
process.on('uncaughtException', (e) => console.error('[atend] excecao nao tratada (seguindo):', e))

// ------------------------------------------------------------------ trava de 1
// Duas cópias do bot na MESMA pasta de auth é o que apaga a sessão: o WhatsApp
// derruba um vínculo pelo outro (440 connectionReplaced) e a sessão morre em
// série. Foi a causa do "bot mudo depois de um tempo" (25/11) e da tempestade de
// 440/405 que deixou o número sem sessão em 30/11. Arquivo de trava com PID:
// segunda instância recusa subir em vez de derrubar a primeira.
function pegaTrava() {
  try {
    const pid = Number(fs.readFileSync(ARQ_LOCK, 'utf8'))
    if (pid && pid !== process.pid && estaVivo(pid)) {
      console.error(`[atend] já existe um bot rodando nesta sessão (pid ${pid}). Não vou subir duas cópias na mesma credencial — o WhatsApp troca o vínculo e a sessão morre.`)
      return false
    }
  } catch { /* sem trava ainda (ou ilegível): segue */ }
  try { fs.writeFileSync(ARQ_LOCK, String(process.pid)) } catch (e) { console.error('[atend] nao consegui gravar a trava:', e?.message || e) }
  const solta = () => { try { if (Number(fs.readFileSync(ARQ_LOCK, 'utf8')) === process.pid) fs.unlinkSync(ARQ_LOCK) } catch {} }
  process.on('exit', solta)
  return true
}
function estaVivo(pid) {
  try { process.kill(pid, 0); return true } catch { return false }
}

// ------------------------------------------------------------- prova de vida
// O vigia (monitor.mjs) reinicia o processo quando este arquivo fica velho: é o
// único jeito de saber que o bot travou com o processo "online".
function bateCoracao() { fs.writeFile(ARQ_HEARTBEAT, String(Date.now()), () => {}) }
// unref: importar este módulo (teste, script) não pode ficar preso por um timer.
setInterval(() => { if (conectado) bateCoracao() }, 5 * 60 * 1000).unref?.()

// Aviso visível no disco quando o bot PARA de responder por problema de sessão.
// Bot mudo é indistinguível de bot funcionando; este arquivo é o que quebra o
// silêncio pra quem abrir a pasta (e o status.mjs mostra ele).
function alerta(texto) {
  try {
    fs.writeFileSync(ARQ_ALERTA, `[${new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}] ${texto}\n`)
  } catch {}
  console.error(`[atend] ALERTA: ${texto}`)
}
function limpaAlerta() { try { fs.unlinkSync(ARQ_ALERTA) } catch {} }

// ------------------------------------------------------------- QR pelo celular
let qrSegredo = null
function segredoDoQr() {
  if (qrSegredo) return qrSegredo
  try { qrSegredo = (fs.readFileSync(ARQ_QR_SEGREDO, 'utf8').trim() || null) } catch {}
  if (!qrSegredo) {
    qrSegredo = crypto.randomBytes(16).toString('hex')
    try { fs.writeFileSync(ARQ_QR_SEGREDO, qrSegredo) } catch {}
  }
  return qrSegredo
}

let sbQr = null
const clienteQr = () => (sbQr ??= createClient(env('NEXT_PUBLIC_SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } }))

let paginaQrPublicada = false
let publicandoQr = false
let ultimoQrPublicado = 0
// Sobe o QR atual para o bucket e avisa uma vez o link da página do app que mostra
// sempre o código novo (o Supabase entrega HTML como texto puro, então a página mora
// no app). Só roda enquanto o bot está esperando alguém escanear.
async function publicaQr() {
  if (publicandoQr || Date.now() - ultimoQrPublicado < 8000) return
  publicandoQr = true
  try {
    const segredo = segredoDoQr()
    const nomePng = `qr-${SLUG}-${segredo}.png`
    const sb = clienteQr()
    const { error } = await sb.storage.from(BUCKET_QR).upload(nomePng, fs.readFileSync(ARQ_QR), {
      contentType: 'image/png', upsert: true, cacheControl: '0',
    })
    if (error) { console.error('[atend] falha ao publicar o QR:', error.message); return }
    ultimoQrPublicado = Date.now()
    if (paginaQrPublicada) return
    paginaQrPublicada = true
    console.log(`[atend] QR pela internet (abra no celular de quem esta na loja): https://tecnocell-cloud.vercel.app/api/bot/qr?loja=${SLUG}&s=${segredo}`)
  } catch (e) {
    console.error('[atend] falha ao publicar o QR:', e?.message || e)
  } finally {
    publicandoQr = false
  }
}


// ------------------------------------------------------------ sessão WhatsApp
let conectado = false
let sockAtual = null
let geracao = 0
let recebeuQr = false
let quedas = 0 // quedas seguidas com sessão válida
let quedas500 = [] // instantes das quedas 500 recentes (badSession = sessão fora de sincronia)
let conflitos = [] // instantes dos conflitos de vínculo (401 conflict) recentes
let semSessao = 0 // tentativas seguidas aguardando alguém escanear
let respondidas = 0
// Estado da sessão atual, para o diagnóstico da queda: saber se o bot caiu quieto
// (nada chegou, nada saiu) ou no meio do atendimento muda a conclusão.
let conectadoEm = 0
const sessao = { lidas: 0, respostas: 0, ultimoEnvio: 0 }
// true quando o número logado não é o da loja (QR escaneado com o celular errado).
// Nesse estado o bot NÃO responde nada: melhor calar do que atender um cliente de
// Teresópolis com a identidade de Petrópolis (foi o que criou sessão duplicada em
// 21/12: o mesmo número em duas pastas, o WhatsApp derrubou uma e as duas caíram).
let identidadeErrada = false

const esperaSemSessao = (n) => Math.min(2000 * Math.pow(2, Math.max(0, n - 1)), 20000) // 2s → 20s (QR fresco)
// Queda com sessão: 15s → 30min. Espaçar é o que evita o servidor invalidar a
// credencial por reconexão em série (300+ quedas numa madrugada já fizeram isso).
const esperaQueda = (n, base = 15000) => Math.min(base * Math.pow(2, Math.max(0, n - 1)), 30 * 60 * 1000)

// Códigos que significam "a credencial morreu": SÓ o 401 (loggedOut). Os outros
// que já estiveram nesta lista apagavam a sessão à toa:
//   440 = outra conexão com o mesmo vínculo entrou (conflito, não credencial morta);
//   405 = recusa de handshake; 409/412 = estado fora de sincronia; 500 = falha de
//   stream; 503 = serviço indisponível. Todos reconectam com a MESMA credencial.
const CODIGO_SESSAO_MORTA = 401
const CODIGO_BANIDO = 403

// Log repetido enche disco. Cada aviso sai no máximo uma vez por janela.
const ultimoLog = new Map()
function deveLogar(chave, janelaMs) {
  const agora = Date.now()
  if (agora - (ultimoLog.get(chave) || 0) < janelaMs) return false
  ultimoLog.set(chave, agora)
  return true
}

// A loja está aberta agora? Usa o MESMO horário que o bot responde em "que horas"
// (configuracoes `horario:<loja_id>`, padrão Seg-Sex 08h-19h, Sáb 08h-17h, Dom
// fechado) e o fuso de São Paulo. Fora do horário o bot fica em silêncio.
// Decisão do dono (21/12): resposta imediata dentro do horário, sem pausa de 1h.
const DIAS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
async function lojaAberta() {
  const h = await horarioDaLojaConfig(LOJA)
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(new Date())
  const p = Object.fromEntries(partes.map((x) => [x.type, x.value]))
  const dia = Math.max(0, DIAS.indexOf(p.weekday))
  const minutos = Number(p.hour) * 60 + Number(p.minute)
  return dentroDoHorario(h, dia, minutos)
}

// Fila por conversa: o contexto e a resposta ficam em ordem, uma mensagem de cada
// vez por cliente (duas mensagens juntas não viram duas respostas concorrentes).
const filas = new Map()
function enfileira(jid, tarefa) {
  const anterior = filas.get(jid) || Promise.resolve()
  const atual = anterior
    .then(tarefa)
    .catch((e) => console.error('[atend] falha ao processar mensagem:', e?.message || e)) // uma mensagem com erro não derruba a sessão
  filas.set(jid, atual)
  atual.then(() => { if (filas.get(jid) === atual) filas.delete(jid) })
  return atual
}

function apagaCredencial() {
  try { for (const f of fs.readdirSync(PASTA_AUTH)) fs.unlinkSync(path.join(PASTA_AUTH, f)) } catch {}
}

// ------------------------------------------------------------- ping horário
// O bot de uma loja manda "qual o pix?" para o da outra e confere se VOLTOU resposta.
// É o teste ponta a ponta do atendimento do WhatsApp: se a sessão sair de sincronia
// (MessageCounterError) a mensagem não chega, e é exatamente isso que este ping pega
// — sem depender de alguém lembrar de testar.
//
// Configuração (ecosystem): BOT_WHATSAPP_PING = número do outro bot (só dígitos),
// BOT_WHATSAPP_PING_TEXTO = pergunta (padrão "qual o pix?"). Sem BOT_WHATSAPP_PING
// desligado. A resposta é reconhecida pela conversa (mesmo jid) e NÃO é respondida
// de volta — senão os dois bots ficariam conversando um com o outro.
const PING_ALVO = (process.env.BOT_WHATSAPP_PING || '').replace(/\D/g, '')
const PING_TEXTO = process.env.BOT_WHATSAPP_PING_TEXTO || 'qual o pix?'
const PING_ESPERA_MS = 90 * 1000
const PING_INTERVALO_MS = 60 * 60 * 1000
let pingEspera = null // { jid, enviadoEm, texto }

function pingDoOutroBot(sock) {
  if (!PING_ALVO || !conectado || !sock) return
  const jid = `${PING_ALVO}@s.whatsapp.net`
  try {
    const res = sock.sendMessage(jid, { text: PING_TEXTO })
    pingEspera = { jid, enviadoEm: Date.now(), texto: PING_TEXTO }
    console.log(`[atend] PING horário enviado para ${PING_ALVO}: "${PING_TEXTO}"`)
    res?.then((r) => {
      const real = r?.key?.remoteJid
      if (real && pingEspera && pingEspera.enviadoEm === pingEspera.enviadoEm) {
        pingEspera.jid = real || pingEspera.jid
      }
    }).catch((e) => console.error('[atend] falha ao enviar o PING:', e?.message || e))
    const meu = pingEspera
    setTimeout(() => {
      if (pingEspera === meu) {
        console.error(`[atend] PING SEM RESPOSTA em ${PING_ESPERA_MS / 1000}s — o bot de ${PING_ALVO} pode estar mudo (sessão fora de sincronia).`)
        pingEspera = null
      }
    }, PING_ESPERA_MS).unref?.()
  } catch (e) {
    console.error('[atend] PING não pôde ser enviado:', e?.message || e)
  }
}

// É a resposta do PING? (mesma conversa e dentro da janela de espera)
function ehRespostaDoPing(jid) {
  if (!pingEspera) return false
  if (pingEspera.jid !== jid) return false
  const seg = ((Date.now() - pingEspera.enviadoEm) / 1000).toFixed(0)
  console.log(`[atend] PING RESPONDIDO em ${seg}s — atendimento do WhatsApp funcionando.`)
  pingEspera = null
  return true
}

// Página do QR: recarrega sozinha e troca o cache do PNG a cada 3s. Sem o
// "?t=" novo o navegador serve a imagem velha e o QR escaneado já expirou.
function escrevePaginaQr() {
  const html = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<title>QR bot WhatsApp — ${LOJA.nome}</title>
<style>
  body { font-family: system-ui, sans-serif; text-align: center; background: #f5f5f5; margin: 0; padding: 24px; }
  h2 { color: #1B6CA8; }
  img { border: 2px solid #ccc; border-radius: 8px; background: #fff; padding: 8px; }
  p { color: #666; }
</style>
</head>
<body>
  <h2>Escaneie o QR agora</h2>
  <img id="qr" width="420" height="420" alt="QR code">
  <p>WhatsApp da loja → Aparelhos conectados → Conectar um aparelho.<br>Esta página troca o QR sozinha a cada 3 segundos.</p>
  <script>setInterval(function(){ document.getElementById('qr').src = 'qr_${SLUG}.png?t=' + Date.now() }, 3000)</script>
</body>
</html>`
  try { fs.writeFileSync(ARQ_PAGINA, html) } catch (e) { console.error('[atend] nao consegui escrever a pagina do QR:', e?.message || e) }
}

function reconecta(motivo, ms) {
  // Esperar de propósito (backoff) não é travamento: bate a prova de vida antes,
  // senão o vigia reinicia um bot que está só respeitando o intervalo.
  bateCoracao()
  if (deveLogar('reconecta', 30 * 1000)) console.log(`[atend] reconectando em ${Math.round(ms / 1000)}s (${motivo})`)
  // SEM unref: este timer é o único que segura o processo enquanto não há socket.
  // Com unref o event loop esvaziava quando o pareamento fechava (408, ~161s) e o
  // processo saía com código 0 — o PM2 religava e virava loop de restart sem nunca
  // deixar o bot aguardando o QR.
  setTimeout(() => {
    iniciaSessao().catch((e) => console.error('[atend] falha ao reconectar:', e?.message || e))
  }, ms)
}

async function iniciaSessao() {
  const minhaGeracao = ++geracao
  const criadoEm = Date.now()
  recebeuQr = false
  bateCoracao()

  // creds.json corrompido no meio da gravação: restaura do .bak e não pede QR de novo.
  try {
    const creds = JSON.parse(fs.readFileSync(path.join(PASTA_AUTH, 'creds.json'), 'utf8'))
    if (!creds?.me?.id || !creds?.signedIdentityKey) throw new Error('incompleto')
  } catch {
    try {
      const bak = JSON.parse(fs.readFileSync(path.join(PASTA_AUTH, 'creds.json.bak'), 'utf8'))
      if (bak?.me?.id && bak?.signedIdentityKey) {
        fs.writeFileSync(path.join(PASTA_AUTH, 'creds.json'), JSON.stringify(bak))
        console.log('[atend] creds corrompido — restaurado do backup (sem QR)')
      }
    } catch {}
  }

  const { state, saveCreds } = await useMultiFileAuthState(PASTA_AUTH)
  const { version } = await fetchLatestBaileysVersion()
  const sock = makeWASocket({
    version, auth: state, logger,
    browser: Browsers.ubuntu('Chrome'), // Chrome normal; o padrão 'Baileys' cai mais
  })

  const idsEnviados = new Set()
  const _send = sock.sendMessage.bind(sock)
  sock.sendMessage = async (jid, content, ...rest) => {
    const res = await _send(jid, content, ...rest)
    sessao.ultimoEnvio = Date.now()
    sessao.respostas++
    const id = res?.key?.id
    if (id) { idsEnviados.add(id); if (idsEnviados.size > 300) { let n = 0; for (const k of idsEnviados) { idsEnviados.delete(k); if (++n >= 150) break } } }
    return res
  }

  // Um vínculo por vez: fecha o socket anterior antes de assumir o novo.
  if (sockAtual && sockAtual !== sock) { try { sockAtual.end?.(new Error('substituido')) } catch {} }
  sockAtual = sock

  // Gravação de creds serializada (EBUSY corrompe o arquivo e derruba a sessão).
  // Número errado NÃO grava: a fila reescrevia o creds.json depois de a credencial
  // errada ter sido apagada, ressuscitando o número errado e virando laço. A checagem
  // é pelo próprio creds (me.id), não por flag: durante o pareamento ainda não há
  // me.id, então salvar continua liberado até escanear.
  let fila = Promise.resolve()
  sock.ev.on('creds.update', () => {
    fila = fila.then(() => {
      const idAtual = String(state?.creds?.me?.id || '').split(/[:@]/)[0].replace(/\D/g, '')
      if (NUMERO_ESPERADO && idAtual && idAtual.slice(-8) !== NUMERO_ESPERADO.slice(-8)) return
      return saveCreds().then(() => {
        try { fs.copyFileSync(path.join(PASTA_AUTH, 'creds.json'), path.join(PASTA_AUTH, 'creds.json.bak')) } catch {}
      })
    }).catch((e) => console.error('[atend] falha ao salvar credenciais:', e?.message || e))
  })

  let fechando = false

  // Rede de proteção: socket que nem abre nem fecha (visto em 25/11 depois do 515
  // do pareamento) deixa o processo "online" e o bot mudo pra sempre.
  const vigia = setTimeout(() => {
    if (minhaGeracao !== geracao || conectado || recebeuQr) return
    console.error('[atend] 90s sem conectar — derrubando o socket e tentando de novo')
    try { sock.end?.(new Error('nao abriu')) } catch {}
    iniciaSessao().catch((e) => console.error('[atend] falha ao reconectar:', e?.message || e))
  }, 90 * 1000)

  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect, qr } = update

    if (qr) {
      recebeuQr = true
      QRCode.toFile(ARQ_QR, qr, { width: 512, margin: 2 })
        .then(() => {
          if (deveLogar('qr', 60 * 1000)) console.log(`[atend] QR pronto pra escanear: ${ARQ_PAGINA}`)
          return publicaQr()
        })
        .catch((e) => console.error('[atend] falha ao salvar QR:', e?.message || e))
    }

    if (connection === 'close') {
      if (fechando || minhaGeracao !== geracao) return
      fechando = true
      conectado = false
      sock.ev.removeAllListeners()
      clearTimeout(vigia)
      // Número errado logado (QR escaneado com o celular de outra loja): a credencial
      // já foi apagada no 'open'. Aqui volta para o modo QR — assim o processo fica
      // vivo esperando o QR certo, em vez de morrer e reiniciar em laço.
      if (identidadeErrada) {
        identidadeErrada = false
        reconecta('número errado — QR novo', 2000)
        return
      }
      const code = lastDisconnect?.error?.output?.statusCode
      // Motivo legível do fechamento: sem isto, "500" não diz se foi conflito de
      // sessão, erro de stream ou o servidor recusando o vínculo (o que decidiu o
      // diagnóstico de 22/12, com queda de hora em hora em ~50 min).
      const motivo = lastDisconnect?.error?.output?.payload?.message
        || lastDisconnect?.error?.message
        || ''
      console.log(`[atend] fechou: código ${code ?? '(sem código)'}${motivo ? ` — ${motivo}` : ''}`)

      // Diagnóstico da queda: com o quê o servidor fechou, quanto tempo a sessão
      // durou e o que o bot estava fazendo. Sem isto "500" não diz nada e a
      // investigação vira chute. Vai para o log e para quedas_<loja>.jsonl.
      try {
        const agoraD = Date.now()
        const diag = {
          quando: new Date(agoraD).toISOString(),
          codigo: code ?? null,
          motivo,
          tipo: lastDisconnect?.error?.type || lastDisconnect?.error?.name || null,
          mensagem: String(lastDisconnect?.error?.message || '').slice(0, 200),
          payload: lastDisconnect?.error?.output?.payload || null,
          durouSeg: conectadoEm ? Math.round((agoraD - conectadoEm) / 1000) : 0,
          lidas: sessao.lidas,
          respostas: sessao.respostas,
          ultimoEnvioHaSeg: sessao.ultimoEnvio ? Math.round((agoraD - sessao.ultimoEnvio) / 1000) : null,
          naoDecifradas: falhasDecript.filter((t) => agoraD - t < 10 * 60 * 1000).length,
          memMB: Math.round(process.memoryUsage().rss / 1048576),
        }
        console.error(`[atend] DIAGNOSTICO da queda: ${JSON.stringify(diag)}`)
        fs.appendFileSync(ARQ_QUEDAS, JSON.stringify(diag) + '\n')
      } catch (e) { console.error('[atend] falha no diagnostico da queda:', e?.message || e) }

      if (code === CODIGO_BANIDO) {
        alerta(`conta BANIDA pelo WhatsApp (403) em ${LOJA.nome}. Parando este número — precisa de número novo.`)
        return
      }
      if (code === CODIGO_SESSAO_MORTA) {
        // 401 chega de dois jeitos e a diferença decide se a credencial morre:
        //   <conflict type="device_removed"> — o vínculo foi DESFEITO (o aparelho
        //     saiu da lista de aparelhos conectados do celular, ou o WhatsApp o
        //     removeu). A credencial está morta: apaga e pede QR. Reconectar com ela
        //     só produziria 401 em série.
        //   outro conflict (sem type, ou replaced já tratado no 440) — outra conexão
        //     assumiu o mesmo vínculo, a sessão segue válida: reconecta com a mesma
        //     credencial e só depois de 3 tentativas em 10 min é que apaga.
        // O Baileys 7 entrega em `error.data` o NÓ FILHO do <stream:error> (o próprio
        // <conflict type="..."/>), não o nó pai: conferir `content` não achava nada e
        // todo conflito caía no caminho de apagar credencial.
        const noErro = lastDisconnect?.error?.data
        const filhoConflito = noErro?.tag === 'conflict'
          ? noErro
          : (Array.isArray(noErro?.content) ? noErro.content.find((c) => c?.tag === 'conflict') : null)
        const tipoConflito = String(filhoConflito?.attrs?.type || '')
        const aparelhoRemovido = tipoConflito === 'device_removed'
        const ehConflito = !!filhoConflito && !aparelhoRemovido
        if (aparelhoRemovido) {
          console.error('[atend] o WhatsApp DESLIGOU este aparelho (conflict device_removed) — a sessão está morta, limpando credencial e gerando QR novo')
        } else if (ehConflito) {
          const agora = Date.now()
          conflitos = conflitos.filter((t) => agora - t < 10 * 60 * 1000)
          conflitos.push(agora)
          if (conflitos.length < 3) {
            quedas++
            const ms = esperaQueda(quedas, 15000)
            console.error(`[atend] conflito de vínculo (401 conflict${tipoConflito ? ` ${tipoConflito}` : ''}) — reconectando em ${Math.round(ms / 1000)}s com a mesma credencial (${conflitos.length} em 10 min)`)
            reconecta('conflito 401', ms)
            return
          }
          console.error(`[atend] conflito em série (${conflitos.length} em 10 min) — a sessão não volta. Limpando credencial e gerando QR novo.`)
          conflitos = []
        } else {
          // Único caso em que apagar a credencial é correto: o WhatsApp encerrou o vínculo.
          console.error(`[atend] sessão encerrada pelo WhatsApp (401) — limpando credencial e gerando QR novo`)
        }
        apagaCredencial()
        quedas = 0
        semSessao = 0
        alerta(aparelhoRemovido
          ? `o WhatsApp desligou o bot de ${LOJA.nome}: o aparelho foi removido na lista de aparelhos conectados do celular. Escaneie o QR de novo: ${ARQ_PAGINA}`
          : `sessão do WhatsApp de ${LOJA.nome} caiu (401). Precisa escanear o QR: ${ARQ_PAGINA}`)
        reconecta('401 — QR novo', 2000)
        return
      }
      // 515 = "reinicie", resposta normal do pareamento concluído. Reconecta na
      // hora com a credencial recém-gravada (sem QR).
      if (code === 515) {
        console.log('[atend] pareamento concluído (515) — reconectando com a credencial salva')
        reconecta('515 — pareamento', 500)
        return
      }
      if (!sock.user) {
        // Aguardando alguém escanear: o pareamento fecha sozinho em ~2,5 min (408).
        semSessao++
        const ms = esperaSemSessao(semSessao)
        if (deveLogar('semSessao', 5 * 60 * 1000)) {
          console.error(`[atend] sem sessão (${code || 'sem código'}) — tentativa ${semSessao}, durou ${((Date.now() - criadoEm) / 1000).toFixed(0)}s. Abra ${ARQ_PAGINA} e escaneie.`)
        }
        reconecta(`sem sessão ${code || ''}`, ms)
        return
      }
      // Queda de verdade. 440 é conflito de vínculo e 405/409/412/503 são recusas
      // transitórias — reconecta com a MESMA credencial, espaçando.
      //
      // 500 é diferente: no Baileys é badSession, e na prática é a sessão fora de
      // sincronia (MessageCounterError / "Failed to decrypt" em série). Reconectar
      // com a mesma credencial deixa o bot "conectado e mudo" para sempre — foi o que
      // aconteceu em 21/12 nas duas lojas. Três 500 em 10 min = credencial morta:
      // limpa e pede QR novo (é o único jeito de voltar a ler mensagem).
      if (code === 500) {
        const agora = Date.now()
        quedas500 = quedas500.filter((t) => agora - t < 10 * 60 * 1000)
        quedas500.push(agora)
        if (quedas500.length >= 3) {
          console.error(`[atend] 500 em série (${quedas500.length} em 10 min) — sessão fora de sincronia. Apagando a credencial morta e gerando QR novo.`)
          apagaCredencial()
          quedas500 = []
          quedas = 0
          semSessao = 0
          alerta(`sessão do WhatsApp de ${LOJA.nome} saiu de sincronia (500 em série: mensagens não são lidas). Escaneie o QR novo: ${ARQ_PAGINA}`)
          reconecta('500 em série — QR novo', 2000)
          return
        }
      }
      quedas++
      const base = code === 440 ? 60000 : 15000 // conflito de vínculo: espera mais
      const ms = esperaQueda(quedas, base)
      console.error(`[atend] conexão caiu (${code || 'sem código'}) — reconectando em ${Math.round(ms / 1000)}s (queda ${quedas}).`)
      if (quedas === 8) alerta(`bot de ${LOJA.nome} caindo repetido (8 quedas seguidas, último código ${code}). Sessão preservada, mas ninguém vai responder até estabilizar.`)
      reconecta(`queda ${code || ''}`, ms)
      return
    }

    if (connection === 'open') {
      if (minhaGeracao !== geracao) { try { sock.end?.(new Error('socket duplicado')) } catch {} return }
      conectado = true
      conectadoEm = Date.now()
      conflitos = []
      sessao.lidas = 0
      sessao.respostas = 0
      sessao.ultimoEnvio = 0
      clearTimeout(vigia)
      quedas = 0
      semSessao = 0
      limpaAlerta()
      bateCoracao()
      // Confere qual número está logado. Compara os 8 últimos dígitos: o nono
      // dígito dos celulares brasileiros aparece e some entre cadastro e WhatsApp.
      const logado = String(sock.user?.id || '').split(/[:@]/)[0].replace(/\D/g, '')
      if (NUMERO_ESPERADO && logado && logado.slice(-8) !== NUMERO_ESPERADO.slice(-8)) {
        identidadeErrada = true
        alerta(`o número logado (${logado}) NÃO é o de ${LOJA.nome} (${NUMERO_ESPERADO}). Apaguei a credencial desse número errado e estou pedindo QR novo — escaneie com o celular de ${LOJA.nome}.`)
        apagaCredencial() // não guarda credencial de número errado
        try { sock.end?.(new Error('numero errado')) } catch {}
        return
      }
      identidadeErrada = false
      if (NUMERO_ESPERADO) console.log(`[atend] número conferido: ${logado} é o de ${LOJA.nome}`)
      console.log(`[atend] conectado como ${LOJA.nome}. Assuntos que ele responde: ${REGRAS.map((r) => r.nome).join(', ') || '(nenhum)'}.`)
    }
  })

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return
    bateCoracao()
    sessao.lidas += messages.length
    for (const msg of messages) {
      const jid = msg.key.remoteJid || ''
      // Número errado logado: NÃO responde nada (silêncio total acontece).
      if (identidadeErrada) continue
      // Mensagem do próprio número: eco do bot ou alguém respondendo na mão. Decisão
      // do dono (21/12): o bot NÃO pausa mais quando a equipe responde — ele responde
      // sempre, na hora, dentro do horário da loja. Só ignora o eco.
      if (msg.key.fromMe) continue
      // Nunca grupo, nunca status/broadcast: o bot só fala em conversa individual.
      if (jid.endsWith('@g.us') || jid === 'status@broadcast') continue
      if (!jid.endsWith('@s.whatsapp.net') && !jid.endsWith('@lid')) continue

      // Resposta do PING horário (o outro bot respondeu): registra e NÃO responde,
      // senão os dois ficariam em conversa infinita.
      if (ehRespostaDoPing(jid)) continue

      const texto = msg.message?.conversation || msg.message?.extendedTextMessage?.text
      const regra = texto ? regraPara(texto) : null
      // Prova de vida sem conteúdo: mostra que a mensagem chegou e qual assunto
      // casou (só número, nunca o texto — é conversa de cliente).
      console.log(`[atend] recebi de ${jid.replace(/@.*/, '')} — assunto: ${regra ? regra.nome : 'nenhum'}`)
      if (!regra) continue // não é assunto do bot: silêncio

      // Uma conversa por vez: duas mensagens seguidas do mesmo cliente ("oi" e
      // "qual o pix?") processavam em paralelo e saíam duas respostas.
      enfileira(jid, async () => {
        try {
          // Dentro do horário de funcionamento da loja: resposta imediata, sem pausa.
          // Fora dele, silêncio (quem responde é a equipe, quando voltar).
          if (!(await lojaAberta())) {
            if (deveLogar(`fora:${LOJA.slug}`, 30 * 60 * 1000)) {
              console.log(`[atend] fora do horário de funcionamento de ${LOJA.nome} — não respondo agora`)
            }
            return
          }
          const resposta = await regra.resposta({ loja: LOJA })
          if (!resposta) return // sem dado cadastrado: melhor calar do que mandar errado
          await sock.sendMessage(jid, { text: resposta })
          respondidas++
          console.log(`[atend] ${regra.nome} respondido (${respondidas} nesta execução)`)
        } catch (e) {
          console.error(`[atend] falha ao responder ${regra.nome}:`, e?.message || e)
        }
      })
    }
  })
}

// Olha o WS de verdade a cada minuto: o Baileys às vezes derruba o WebSocket sem
// emitir 'close' e o bot fica "conectado" e mudo. UM intervalo para o processo
// inteiro — criar isso dentro de iniciaSessao deixava um timer novo a cada
// reconexão, e cada timer podia abrir outra sessão (lado do 440 em série).
// PING horário (só na loja que tiver BOT_WHATSAPP_PING): manda a pergunta para o
// bot da outra loja e confere a resposta. Roda a cada hora e mais uma vez 2 min
// depois de conectar, para pegar o problema cedo.
if (PING_ALVO) {
  setInterval(() => pingDoOutroBot(sockAtual), PING_INTERVALO_MS).unref?.()
  setTimeout(() => pingDoOutroBot(sockAtual), 2 * 60 * 1000).unref?.()
}

setInterval(() => {
  if (!conectado || !sockAtual) return
  const ws = sockAtual.ws
  if (ws && typeof ws.isOpen === 'boolean' && !ws.isOpen) {
    console.error('[atend] ws fechado sem aviso — reconectando.')
    conectado = false
    iniciaSessao().catch((e) => console.error('[atend] falha ao reconectar:', e?.message || e))
  }
}, 60 * 1000).unref?.()

// Só sobe sozinho quando executado direto (node bot-whatsapp/atendimento.mjs).
// Importado (pelo teste) só entrega as funções puras.
const executadoDireto = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href
if (executadoDireto) {
  if (!pegaTrava()) process.exit(0)
  escrevePaginaQr()
  console.log(`[atend] bot de atendimento — ${LOJA.nome} (auth_${SLUG})`)
  if (process.argv.includes('--parear')) {
    console.log('[atend] --parear: limpando credencial e pedindo QR novo de propósito')
    apagaCredencial()
    alerta(`--parear executado: escaneie o QR em ${ARQ_PAGINA}`)
  }
  iniciaSessao().catch((e) => {
    console.error('[atend] não consegui iniciar a sessão:', e?.message || e)
    process.exit(1)
  })
}
