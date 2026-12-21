// Vigia dos bots de atendimento: se a prova de vida (heartbeat_<loja>.txt) ficar
// velha demais, reinicia o processo DAQUELA loja. Roda como app separado no PM2
// (tecnocell-bot-monitor).
//
// Por que isto existe: o PM2 mostra "online" mesmo quando o processo está vivo e
// mudo (event loop travado, socket zumbi). Sem vigia, bot parado é indistinguível
// de bot funcionando e o cliente fica sem resposta por dias.
//
// Nunca mexe na credencial: só reinicia o processo, e o bot reconecta sozinho com
// a sessão que está no disco. Limite de 1 reinício por app a cada 20 min, para um
// problema de verdade não virar tempestade de reinício.
import fs from 'node:fs'
import path from 'node:path'
import { exec, execSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const DIR = path.dirname(fileURLToPath(import.meta.url))
const DATA = path.join(DIR, 'data')
const LIMITE_MS = 20 * 60 * 1000 // 20 min sem sinal = travado
const INTERVALO_MS = 5 * 60 * 1000 // checa a cada 5 min
const MIN_ENTRE_REINICIOS_MS = 20 * 60 * 1000

// Um app por loja no PM2. Loja nova = uma linha aqui.
const APPS = [
  { slug: 'petropolis', app: 'tecnocell-bot' },
  { slug: 'teresopolis', app: 'tecnocell-bot-teresopolis' },
]

const ultimoReinicio = new Map()

// Loja desligada de propósito (pm2 stop) tem heartbeat velho por definição. Reiniciar
// aí é acordar o bot pelas costas de quem parou — cria QR à toa e, pior, abre sessão
// numa pasta que deveria ficar quieta. Só vigia app que está ONLINE.
function appOnline(app) {
  try {
    const j = JSON.parse(execSync('pm2 jlist', { encoding: 'utf8' }))
    return (j.find((p) => p.name === app)?.pm2_env?.status ?? '') === 'online'
  } catch { return false }
}

function checar({ slug, app }) {
  const arq = path.join(DATA, `heartbeat_${slug}.txt`)
  let t = null
  try { t = Number(fs.readFileSync(arq, 'utf8')) } catch { /* sem arquivo: app ainda não subiu */ }
  // Sem heartbeat = bot começando (não reinicia). Só reinicia se o arquivo EXISTE
  // e está velho — aí sim é sinal de travamento.
  if (t === null || !Number.isFinite(t)) return
  const idade = Date.now() - t
  if (idade <= LIMITE_MS) return
  if (!appOnline(app)) return // app parado de propósito: não acorda
  if (Date.now() - (ultimoReinicio.get(app) || 0) < MIN_ENTRE_REINICIOS_MS) {
    console.log(`[monitor] ${app}: heartbeat velho (${Math.round(idade / 60000)} min) mas reiniciei há pouco — esperando`)
    return
  }
  ultimoReinicio.set(app, Date.now())
  console.log(`[monitor] ${app}: heartbeat velho (${Math.round(idade / 60000)} min) — reiniciando`)
  exec(`pm2 restart ${app}`, (err, stdout) => {
    if (err) console.error(`[monitor] falha ao reiniciar ${app}:`, err.message)
    else console.log('[monitor] ok:', (stdout || '').trim())
  })
}

const checarTodos = () => { for (const item of APPS) checar(item) }
checarTodos()
setInterval(checarTodos, INTERVALO_MS)
