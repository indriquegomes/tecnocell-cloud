// Muda a HORA dos lembretes de PAGAMENTO de 09:00 para 05:00 (horário de Brasília) — os
// avisos de pagamento passam a aparecer na barra a partir das 5h da manhã.
// A hora é comparada em minutos do dia no fuso de São Paulo (lib/lembretes.ts, hojeSP):
// não precisa de migration.
//
// DRY por padrão; grava com `--aplicar`.
// Uso: node scripts/arquivo/ajustar-hora-lembretes-pagamento-5h.mjs [--aplicar]
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import { pendentesDeHoje } from '@/lib/lembretes'

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const APLICAR = process.argv.includes('--aplicar')
const NOVA_HORA = '05:00:00'
const sp = (d) => new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })

const { data: todos } = await s.from('lembretes').select('*').eq('tipo', 'pagamento').order('titulo')
console.log('lembretes de pagamento:', (todos ?? []).length, '| agora (SP):', sp(new Date()))
for (const l of todos ?? []) console.log(` ${l.hora} | ${l.ativo ? 'ativo' : 'pausado'} | dias ${JSON.stringify(l.dias)} | ${l.titulo} | ${l.id}`)

if (!APLICAR) { console.log('\nvou gravar hora =', NOVA_HORA, 'nos', (todos ?? []).length, 'lembretes de pagamento. DRY RUN — rode com --aplicar.'); process.exit(0) }

const agora = new Date().toISOString()
const backup = { feitoEm: agora, nova_hora: NOVA_HORA, antes: todos ?? [], DESFAZER: 'update lembretes set hora = <antes[].hora> where id = <antes[].id>' }
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-hora-lembretes-pagamento-${agora.replace(/[:.]/g, '-')}.json`

for (const l of todos ?? []) {
  const { error } = await s.from('lembretes').update({ hora: NOVA_HORA }).eq('id', l.id)
  if (error) throw new Error(`hora do lembrete ${l.titulo}: ${error.message}`)
}
fs.writeFileSync(arquivo, JSON.stringify(backup, null, 1))

// confere pelo próprio cálculo do app
const { data: ativos } = await s.from('lembretes').select('id, titulo, descricao, perfil_id, cargo_id, hora, dias, ativo, tipo, valor, chave_pix').eq('ativo', true)
const sete = new Date(Date.now() - 7 * 86400000).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
const { data: feitos } = await s.from('lembretes_feitos').select('lembrete_id, perfil_id, feito_em, data').gte('data', sete)
const pend = pendentesDeHoje(ativos ?? [], feitos ?? [], 'indrique', null, new Date(), true)
const pags = pend.filter((p) => p.tipo === 'pagamento')
console.log('\npagamentos pendentes agora (cálculo do app):', pags.length)
for (const p of pags) console.log(`  ${p.hora} ${p.titulo} | desde ${p.minutosDesde} min`)
console.log('backup + DESFAZER:', arquivo)
