// WRITE: bloqueia clientes para compra (pessoas.bloqueado_venda = true) com motivo.
// Grava backup do estado anterior em docs/registros-banco/ e imprime como DESFAZER.
//
// Uso: node scripts/bloquear-cliente.mjs "NOME" "MOTIVO" ["OUTRO NOME" "MOTIVO" ...]
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const args = process.argv.slice(2)
if (args.length < 2 || args.length % 2 !== 0) {
  console.error('uso: node scripts/bloquear-cliente.mjs "NOME" "MOTIVO" ["NOME" "MOTIVO" ...]')
  process.exit(1)
}

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })

const antes = []
const desfazer = []

for (let i = 0; i < args.length; i += 2) {
  const nome = args[i].trim()
  const motivo = args[i + 1].trim()

  const { data: achados, error } = await s.from('pessoas')
    .select('id, nome, ativo, nao_vender, nao_vender_motivo, bloqueado_venda')
    .ilike('nome', nome).limit(5)
  if (error) throw new Error(error.message)
  const exatos = (achados ?? []).filter((p) => p.nome.trim().toUpperCase() === nome.toUpperCase())
  const alvo = exatos[0] ?? (achados ?? [])[0]
  if (!alvo) { console.log(`⚠️  "${nome}" não encontrado — nada feito`); continue }
  if (exatos.length > 1) console.log(`⚠️  "${nome}": ${exatos.length} fichas com o nome exato — usando ${alvo.id}`)

  antes.push(alvo)
  desfazer.push(`update pessoas set bloqueado_venda=false, nao_vender_motivo=${alvo.nao_vender_motivo ? `'${alvo.nao_vender_motivo.replace(/'/g, "''")}'` : 'null'} where id='${alvo.id}';`)

  const { error: e2 } = await s.from('pessoas')
    .update({ bloqueado_venda: true, nao_vender_motivo: motivo, nao_vender: true })
    .eq('id', alvo.id)
  if (e2) throw new Error(`falha ao bloquear ${alvo.nome}: ${e2.message}`)

  const { data: depois } = await s.from('pessoas').select('nome, bloqueado_venda, nao_vender, nao_vender_motivo').eq('id', alvo.id).single()
  console.log(`🚫 ${depois?.nome} · bloqueado=${depois?.bloqueado_venda} · aviso=${depois?.nao_vender}`)
  console.log(`   motivo: ${depois?.nao_vender_motivo}`)
}

const arq = `docs/registros-banco/bloqueio-clientes-${new Date().toISOString().replace(/[:.]/g, '-')}.json`
fs.writeFileSync(arq, JSON.stringify({
  quando: new Date().toISOString(),
  o_que: 'bloqueado_venda = true nos clientes abaixo (o PDV recusa a venda; senha de liberação libera)',
  desfazer: desfazer.join('\n'),
  antes,
}, null, 2), 'utf8')
console.log(`\nbackup + DESFAZER: ${arq}`)

const { data: todos } = await s.from('pessoas').select('nome, nao_vender_motivo').eq('bloqueado_venda', true).order('nome')
console.log(`\nBLOQUEADOS hoje (${todos?.length ?? 0}):`)
for (const p of todos ?? []) console.log(`  · ${p.nome} — ${p.nao_vender_motivo ?? '(sem motivo)'}`)
