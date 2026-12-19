// LIGA as 12 parcelas do aluguel de Petrópolis (pendentes, R$ 2.600,00 cada) à ficha do
// Edson Canedo (caffd4e4-bb61-49fb-b764-afdb8e148103) — elas estavam só pelo nome.
// As duas parcelas antigas pagas (1/4 e 2/4) já têm a ficha; estas ficaram sem.
// DRY por padrão; grava com `--aplicar`.
// Uso: node scripts/arquivo/ligar-aluguel-edson-canedo.mjs [--aplicar]
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const APLICAR = process.argv.includes('--aplicar')
const brl = (n) => (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const EDSON = 'caffd4e4-bb61-49fb-b764-afdb8e148103'

const { data: alvos } = await s.from('lancamentos').select('id, valor, descricao, status').is('pessoa_id', null).ilike('descricao', '%aluguel loja petropolis%').eq('status', 'pendente').ilike('pessoa_nome', '%Edson Canedo%')
console.log('linhas a ligar:', (alvos ?? []).length, '| total R$', brl((alvos ?? []).reduce((t, l) => t + Number(l.valor ?? 0), 0)))
for (const l of alvos ?? []) console.log(`  ${l.descricao} | R$ ${brl(l.valor)} | ${l.status}`)
if (!APLICAR) { console.log('\nDRY RUN — rode com --aplicar.'); process.exit(0) }

const agora = new Date().toISOString()
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-aluguel-edson-${agora.replace(/[:.]/g, '-')}.json`
fs.writeFileSync(arquivo, JSON.stringify({ feitoEm: agora, linhas_antes: alvos ?? [], pessoa_id: EDSON,
  DESFAZER: `update lancamentos set pessoa_id = null where id in (${(alvos ?? []).map((l) => `'${l.id}'`).join(',')})` }, null, 1))

const ids = (alvos ?? []).map((l) => l.id)
if (ids.length) {
  const { error } = await s.from('lancamentos').update({ pessoa_id: EDSON, updated_at: agora }).in('id', ids)
  if (error) throw new Error('ligar aluguel: ' + error.message)
}
const { data: depois } = await s.from('lancamentos').select('pessoa_id').is('pessoa_id', null).ilike('descricao', '%aluguel loja petropolis%').eq('status', 'pendente')
console.log('\nprontas. ainda sem ficha (aluguel pendente):', (depois ?? []).length)
console.log('backup + DESFAZER:', arquivo)
