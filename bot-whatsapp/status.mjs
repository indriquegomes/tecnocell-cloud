// Situação do bot de atendimento num comando: node bot-whatsapp/status.mjs
// Só LÊ (credencial, heartbeat, alerta, QR, log do PM2 e o log local de conversas).
// Não conecta no WhatsApp, não escreve no banco, não reinicia nada.
import fs from 'node:fs'
import path from 'node:path'
import { execSync } from 'node:child_process'
import { DatabaseSync } from 'node:sqlite'
import { RAIZ_REPO, env } from '../bot/lib/env.mjs'

const DIR = path.join(RAIZ_REPO, 'bot-whatsapp', 'data')
const LOGS = path.join(process.env.USERPROFILE || '', '.pm2', 'logs')
const linha = (rotulo, valor) => console.log(`${rotulo.padEnd(22)} ${valor}`)
const idadeMin = (ms) => Math.round((Date.now() - ms) / 60000)

// Qual loja inspecionar: `node bot-whatsapp/status.mjs teresopolis`. Sem argumento,
// usa o BOT_WHATSAPP_LOJA do processo principal (Petrópolis).
const slug = (process.argv[2] || env('BOT_WHATSAPP_LOJA') || 'petropolis').toLowerCase()
const NOME_APP = slug === 'petropolis' ? 'tecnocell-bot' : `tecnocell-bot-${slug}`

let lista = []
try { lista = JSON.parse(execSync('pm2 jlist', { encoding: 'utf8' })) } catch { /* PM2 fora do ar */ }
const pm2 = lista.find((p) => p.name === NOME_APP) ?? null
const vigia = lista.find((p) => p.name === 'tecnocell-bot-monitor') ?? null

const arquivo = (nome) => {
  try { return fs.statSync(path.join(DIR, nome)) } catch { return null }
}
const le = (nome, def = '') => { try { return fs.readFileSync(path.join(DIR, nome), 'utf8') } catch { return def } }

const pastaAuth = path.join(DIR, `auth_${slug}`)
const temCreds = fs.existsSync(path.join(pastaAuth, 'creds.json'))
const arquivosAuth = (() => { try { return fs.readdirSync(pastaAuth).length } catch { return 0 } })()

const hb = arquivo(`heartbeat_${slug}.txt`)
const hbMs = hb ? Number(le(`heartbeat_${slug}.txt`)) : null
const qr = arquivo(`qr_${slug}.png`)
const alerta = le(`ALERTA-${slug}.txt`).trim()
const logOut = (() => { try { return fs.statSync(path.join(LOGS, 'tecnocell-bot-out.log')) } catch { return null } })()
const logErr = (() => { try { return fs.statSync(path.join(LOGS, 'tecnocell-bot-error.log')) } catch { return null } })()

console.log('\n=== BOT WHATSAPP — SITUAÇÃO ===\n')
linha('Loja:', slug)
linha('Processo (PM2):', pm2
  ? `${pm2.pm2_env.status} · uptime ${Math.round((Date.now() - pm2.pm2_env.pm_uptime) / 60000)} min · ${pm2.pm2_env.restart_time} restart(s) · pid ${pm2.pid}`
  : 'NÃO ESTÁ NO AR (pm2 fora do ar ou processo inexistente)')
linha('Vigia (monitor):', vigia ? vigia.pm2_env.status : 'NÃO ESTÁ NO AR')
linha('Sessão salva:', temCreds ? `auth_${slug} — creds.json presente (${arquivosAuth} arquivos)` : `auth_${slug} — SEM creds.json (${arquivosAuth} arquivos)`)
linha('Prova de vida:', hbMs ? `${idadeMin(hbMs)} min atrás` : 'nunca gravada')
linha('QR gerado:', qr ? `${idadeMin(qr.mtimeMs)} min atrás (${Math.round(qr.size / 1024)} KB)` : 'nenhum')
linha('Log PM2:', `out ${logOut ? (logOut.size / 1048576).toFixed(1) + ' MB' : '—'} · err ${logErr ? (logErr.size / 1048576).toFixed(1) + ' MB' : '—'}`)
linha('Chave Supabase:', env('SUPABASE_SERVICE_ROLE_KEY') ? 'configurada' : 'FALTANDO (.env.local) — bot não lê a chave PIX')

// Conversas gravadas no log local (telefone truncado) — registro do bot antigo.
try {
  const db = new DatabaseSync(path.join(DIR, 'bot-whatsapp.db'), { readOnly: true })
  const total = db.prepare('select count(*) c from conversas').get().c
  const ultima = db.prepare('select max(criado_em) m from conversas').get().m
  linha('Log local (antigo):', `${total} conversas · última em ${ultima}`)
} catch { /* sem banco ainda */ }

console.log('')
if (alerta) {
  console.log('>>> ALERTA GRAVADO PELO BOT:')
  console.log('    ' + alerta)
  console.log('')
}
if (!temCreds) {
  console.log('>>> Sem credencial: o bot NÃO conecta sozinho. Abra e escaneie:')
  console.log('    ' + path.join(DIR, `QR-bot-${slug}.html`))
  console.log('    (WhatsApp da loja → Aparelhos conectados → Conectar um aparelho)\n')
} else if (hbMs && Date.now() - hbMs > 20 * 60 * 1000) {
  console.log('>>> Prova de vida velha com credencial salva: o processo pode estar travado.')
  console.log('    pm2 restart tecnocell-bot   (o vigia faz isso sozinho a cada 20 min)\n')
} else if (pm2 && pm2.pm2_env.status === 'online') {
  console.log('>>> Processo no ar. Se o cliente reclamar de silêncio, olhe o log de erro, não o de saída.\n')
}
