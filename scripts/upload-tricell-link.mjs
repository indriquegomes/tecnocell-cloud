import fs from 'node:fs'
import path from 'node:path'
import { createClient } from '@supabase/supabase-js'

function loadEnv() {
  const p = path.join(process.cwd(), '.env.local')
  if (!fs.existsSync(p)) return {}
  const env = {}
  for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (m) env[m[1]] = m[2].replace(/^['"]|['"]$/g, '').trim()
  }
  return env
}

const env = loadEnv()
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY)

const filePath = path.join(process.cwd(), 'tricell-pecas-abertas-e-devolvidas.xlsx')
const buf = fs.readFileSync(filePath)
const nome = process.argv[2] || ('tricell-pecas-' + new Date().toISOString().slice(0,10) + '.xlsx')
const { data, error } = await sb.storage.from('produtos').upload('relatorios/' + nome, buf, { contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', upsert: true })
if (error) { console.log('ERRO: ' + error.message); process.exit(1) }
const pub = sb.storage.from('produtos').getPublicUrl('relatorios/' + nome)
console.log(pub.data.publicUrl)
