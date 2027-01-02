#!/usr/bin/env node
// BAIXA OS COMPROVANTES DE UM DIA PARA UMA PASTA — para o dono e o agente olharem
// uma imagem por uma imagem o que o bot contou.
//
// Por que existe: a contagem do PIX do dia sai de `comprovantes_pix`, que guarda a
// leitura (valor, pagador, destinatário, ID) e só a REFERÊNCIA da imagem
// (`arquivo_file_id`). Para ver a foto é preciso pedir ao Telegram com o token do bot
// daquela loja — token que mora no `.env.local` da máquina que roda o bot. Este script
// faz isso sem gravar token em lugar nenhum: lê do ambiente, baixa, e só.
//
// NÃO altera nada no banco: só SELECT e download.
//
// Uso (na máquina que tem o .env.local com o token do bot):
//   node scripts/baixar-comprovantes.mjs --loja teresopolis --data 2026-12-31 --dest "STOR ONE"
//   node scripts/baixar-comprovantes.mjs --loja teresopolis --data 2026-12-31 --simular
//
// Gera em --pasta (padrão docs/registros/<ano-mês>/comprovantes-<loja>-<data>):
//   00-08h20-R$37,00-marcel-eduardo.jpg  (uma imagem por comprovante)
//   indice.csv                           (ordem, hora, valor, pagador, status, msg, ID, arquivo)

import fs from 'node:fs'
import path from 'node:path'

const RAIZ = path.resolve(import.meta.dirname, '..')
const args = process.argv.slice(2)
const arg = (nome, def = null) => {
  const i = args.indexOf('--' + nome)
  if (i < 0) return def
  const v = args[i + 1]
  return v && !v.startsWith('--') ? v : true
}

// mesmo .env.local do bot (bot/lib/env.mjs) — nada de copiar segredo para outro arquivo
const arquivoEnv = process.env.BOT_ENV_FILE || path.join(RAIZ, '.env.local')
if (fs.existsSync(arquivoEnv)) {
  for (const linha of fs.readFileSync(arquivoEnv, 'utf8').split(/\r?\n/)) {
    const i = linha.indexOf('=')
    if (i <= 0 || linha.trim().startsWith('#')) continue
    const k = linha.slice(0, i).trim()
    const v = linha.slice(i + 1).trim().replace(/^["']|["']$/g, '')
    if (process.env[k] == null || process.env[k] === '') process.env[k] = v
  }
} else {
  console.error('Não achei', arquivoEnv, '— rode na máquina do bot (a que tem o token).')
  process.exit(1)
}

const loja = String(arg('loja', 'teresopolis')).toLowerCase()
const data = String(arg('data', '')) || new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
const dest = arg('dest', null)
const simular = args.includes('--simular')
const token = process.env['TELEGRAM_TOKEN_' + loja.toUpperCase()] || ''
const chat = process.env['TELEGRAM_GRUPO_' + loja.toUpperCase()] || ''

if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) { console.error('--data precisa ser AAAA-MM-DD'); process.exit(1) }
if (!chat) { console.error(`Falta TELEGRAM_GRUPO_${loja.toUpperCase()} no .env.local.`); process.exit(1) }
if (!token && !simular) { console.error(`Falta TELEGRAM_TOKEN_${loja.toUpperCase()} no .env.local desta máquina.`); process.exit(1) }

const SUPA = process.env.NEXT_PUBLIC_SUPABASE_URL
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!SUPA || !KEY) { console.error('Falta NEXT_PUBLIC_SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY.'); process.exit(1) }

const rest = async (q) => {
  const r = await fetch(`${SUPA}/rest/v1/${q}`, { headers: { apikey: KEY, Authorization: 'Bearer ' + KEY } })
  const j = await r.json()
  if (!r.ok) throw new Error('supabase: ' + JSON.stringify(j).slice(0, 200))
  return j
}

const inicio = `${data}T00:00:00-03:00`
const fim = new Date(new Date(`${data}T12:00:00-03:00`).getTime() + 24 * 3600_000).toISOString()
const filtroDest = dest ? `&destinatario=ilike.*${encodeURIComponent(String(dest))}*` : ''
const linhas = []
for (let off = 0; ; off += 1000) {
  const p = await rest(
    `comprovantes_pix?select=telegram_message_id,recebido_em,valor,pagador,destinatario,status,formato,transacao_id,arquivo_file_id`
    + `&telegram_chat_id=eq.${chat}&recebido_em=gte.${encodeURIComponent(inicio)}&recebido_em=lt.${encodeURIComponent(fim)}${filtroDest}`
    + `&order=recebido_em.asc&offset=${off}&limit=1000`)
  linhas.push(...p)
  if (p.length < 1000) break
}

const pasta = String(arg('pasta', path.join('docs', 'registros', data.slice(0, 7), `comprovantes-${loja}-${data}`)))
if (!simular) fs.mkdirSync(pasta, { recursive: true })

const hora = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }).replace(':', 'h')
const brl = (n) => Number(n || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const limpo = (s, n = 28) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, n)

console.log(`${loja} · ${data} · ${linhas.length} comprovantes${dest ? ' · destino ~ ' + dest : ''}`)
const indice = ['ordem;hora;valor;pagador;status;msg;id_transacao;arquivo']
let baixadas = 0
for (let i = 0; i < linhas.length; i++) {
  const c = linhas[i]
  const ordem = String(i + 1).padStart(2, '0')
  const nomeBase = `${ordem}-${hora(c.recebido_em)}-R$${brl(c.valor).replace('.', ',')}-${limpo(c.pagador) || 'sem-pagador'}`
  console.log(`${ordem} ${hora(c.recebido_em)} R$ ${brl(c.valor)} ${c.status} ${String(c.pagador ?? '').slice(0, 28)}`)
  if (!c.arquivo_file_id) {
    indice.push([ordem, hora(c.recebido_em), brl(c.valor), c.pagador ?? '', c.status, c.telegram_message_id, c.transacao_id ?? '', '(sem arquivo)'].join(';'))
    continue
  }
  if (simular) {
    indice.push([ordem, hora(c.recebido_em), brl(c.valor), c.pagador ?? '', c.status, c.telegram_message_id, c.transacao_id ?? '', nomeBase].join(';'))
    continue
  }
  const gf = await fetch(`https://api.telegram.org/bot${token}/getFile?file_id=${encodeURIComponent(c.arquivo_file_id)}`).then((r) => r.json())
  if (!gf?.ok) {
    console.error('   falhou getFile:', gf?.description || '?')
    indice.push([ordem, hora(c.recebido_em), brl(c.valor), c.pagador ?? '', c.status, c.telegram_message_id, c.transacao_id ?? '', '(falhou getFile)'].join(';'))
    continue
  }
  const caminho = gf.result.file_path
  const ext = path.extname(caminho) || (c.formato === 'pdf' ? '.pdf' : '.jpg')
  const buf = Buffer.from(await (await fetch(`https://api.telegram.org/file/bot${token}/${caminho}`)).arrayBuffer())
  const arquivo = nomeBase + ext
  fs.writeFileSync(path.join(pasta, arquivo), buf)
  baixadas++
  indice.push([ordem, hora(c.recebido_em), brl(c.valor), c.pagador ?? '', c.status, c.telegram_message_id, c.transacao_id ?? '', arquivo].join(';'))
  await new Promise((r) => setTimeout(r, 250))
}

if (!simular) {
  fs.writeFileSync(path.join(pasta, 'indice.csv'), indice.join('\n') + '\n', 'utf8')
  console.log(`\n${baixadas} imagens salvas em ${pasta}`)
} else {
  console.log('\n--simular: nada foi baixado. Pastas e nomes seriam:\n' + pasta)
}
