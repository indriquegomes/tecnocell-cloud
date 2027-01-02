#!/usr/bin/env node
// CONFERIR OS COMPROVANTES DE UM DIA — lista pronta para mandar ao fornecedor.
//
// Monta, a partir de `comprovantes_pix`, a lista do jeito que o fechamento conta:
// um comprovante por linha (hora, valor, pagador, ID da transação), o total, e —
// SEPARADOS — os comprovantes cuja mensagem já foi apagada do grupo (contam no total,
// mas não estão no Telegram). É o que tira a dúvida "o app fala 26 e no grupo eu acho 23".
//
// Só lê o banco. Gera um .txt e um .csv na pasta do mês.
//
// Uso:
//   node scripts/conferir-comprovantes.mjs --loja teresopolis --data 2026-12-31
//   node scripts/conferir-comprovantes.mjs --loja teresopolis --data 2026-12-31 --dest "STOR ONE"
//   node scripts/conferir-comprovantes.mjs --loja petropolis --data 2027-01-02 --dest H2O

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

const env = Object.fromEntries(
  fs.readFileSync(path.join(RAIZ, '.env.local'), 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const SUPA = env.NEXT_PUBLIC_SUPABASE_URL
const KEY = env.SUPABASE_SERVICE_ROLE_KEY
const LOJAS = {
  petropolis: { id: 'e41aa9ea-820d-44d2-a04a-2e4efc8b0946', nome: 'Petrópolis', chat: '-5388974048' },
  teresopolis: { id: '81791d01-dc4a-485c-bbb8-f2b4cda6731c', nome: 'Teresópolis', chat: '-5518480222' },
}
const loja = String(arg('loja', 'teresopolis')).toLowerCase()
const L = LOJAS[loja]
const data = String(arg('data', '')) || new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
const dest = arg('dest', null)
if (!L) { console.error('--loja: petropolis ou teresopolis'); process.exit(1) }
if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) { console.error('--data precisa ser AAAA-MM-DD'); process.exit(1) }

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
    `comprovantes_pix?select=telegram_message_id,recebido_em,valor,pagador,destinatario,status,formato,transacao_id,extraido_raw`
    + `&telegram_chat_id=eq.${L.chat}&recebido_em=gte.${encodeURIComponent(inicio)}&recebido_em=lt.${encodeURIComponent(fim)}${filtroDest}`
    + `&order=recebido_em.asc&offset=${off}&limit=1000`)
  linhas.push(...p)
  if (p.length < 1000) break
}

// mesma régua do fechamento (lib/pix-destinos separarComprovantes): duplicado sai, apagado
// continua contando e é listado à parte, nao_comprovante sai.
const vistos = new Set()
const validos = []
const fora = []
for (const c of linhas) {
  if (c.status === 'nao_comprovante' || c.status === 'furo') continue
  if (c.status === 'duplicado') continue
  const tx = String(c.transacao_id ?? '').trim()
  if (tx) { if (vistos.has(tx)) continue; vistos.add(tx) }
  if (c.status === 'apagado') fora.push(c)
  validos.push(c)
}
const hora = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' })
const brl = (n) => 'R$ ' + Number(n || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const soma = (arr) => arr.reduce((s, c) => s + (Number(c.valor) || 0), 0)
const ordem = (a, b) => String(a.recebido_em).localeCompare(String(b.recebido_em))

const destinos = [...new Set(validos.map((c) => (c.destinatario || '—').toUpperCase()))].sort()
const txt = []
txt.push(`COMPROVANTES DE PIX — ${L.nome} — ${data.split('-').reverse().join('/')}${dest ? ' — ' + dest : ''}`)
txt.push(`Total que conta: ${validos.length} comprovantes — ${brl(soma(validos))}`)
txt.push('')
txt.push('COMPROVANTES (na ordem em que chegaram)')
validos.sort(ordem).forEach((c, i) => {
  const marca = c.status === 'apagado' ? '  [FOTO APAGADA DO GRUPO]' : ''
  txt.push(`${String(i + 1).padStart(2, '0')}  ${hora(c.recebido_em)}  ${brl(c.valor).padStart(11)}  ${(c.pagador || 'sem pagador')}  ·  ${c.destinatario || '—'}  ·  ID ${c.transacao_id || '—'}${marca}`)
})
if (fora.length) {
  txt.push('')
  txt.push(`ATENÇÃO: ${fora.length} comprovante(s) desta lista NÃO estão mais no grupo (mensagem apagada depois de lida) e somam ${brl(soma(fora))}:`)
  fora.sort(ordem).forEach((c) => txt.push(`   ${hora(c.recebido_em)}  ${brl(c.valor)}  ${c.pagador || 'sem pagador'}  ·  ID ${c.transacao_id || '—'}`))
  txt.push(`   Eles CONTAM no total (o PIX existiu). Sem eles, o que está no grupo é ${validos.length - fora.length} comprovantes e ${brl(soma(validos) - soma(fora))}.`)
}
txt.push('')
txt.push(`Conferido em ${new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })} — fonte: comprovantes_pix do grupo do Telegram.`)

const csv = ['ordem;hora;valor;pagador;destinatario;status;formato;id_transacao;mensagem']
validos.sort(ordem).forEach((c, i) => csv.push([String(i + 1).padStart(2, '0'), hora(c.recebido_em), Number(c.valor).toFixed(2).replace('.', ','), c.pagador || '', c.destinatario || '', c.status, c.formato, c.transacao_id || '', c.telegram_message_id].join(';')))

const pasta = path.join(RAIZ, 'docs', 'registros', data.slice(0, 7))
fs.mkdirSync(pasta, { recursive: true })
const base = `comprovantes-${loja}-${data}${dest ? '-' + String(dest).replace(/\W+/g, '') : ''}`
fs.writeFileSync(path.join(pasta, base + '.txt'), txt.join('\n') + '\n', 'utf8')
fs.writeFileSync(path.join(pasta, base + '.csv'), csv.join('\n') + '\n', 'utf8')

console.log(txt.join('\n'))
console.log('')
console.log('arquivos: ' + path.join('docs', 'registros', data.slice(0, 7), base + '.txt') + ' e .csv')
console.log('destinos nesta lista: ' + destinos.join(' · '))
