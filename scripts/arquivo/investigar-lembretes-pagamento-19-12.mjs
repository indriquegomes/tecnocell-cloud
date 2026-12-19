// SÓ LÊ. Lembretes de pagamento (tela Pagamentos Recorrentes) e o que foi feito hoje/ontem.
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const sp = (d) => d ? new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '-'
const hoje = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
console.log('hoje (SP):', hoje, '|', new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }))

const { data: lemb } = await s.from('lembretes').select('*').order('hora')
console.log('\n=== lembretes cadastrados ===', (lemb ?? []).length)
const tipos = {}
for (const l of lemb ?? []) tipos[l.tipo ?? '(vazio)'] = (tipos[l.tipo ?? '(vazio)'] ?? 0) + 1
console.log('por tipo:', JSON.stringify(tipos))
for (const l of lemb ?? []) {
  if (String(l.tipo ?? '') !== 'pagamento') continue
  console.log(` ${l.hora ?? '--:--'} | ${l.titulo ?? l.descricao ?? l.nome ?? '?'} | tipo ${l.tipo} | ativo ${l.ativo ?? '?'} | dias ${JSON.stringify(l.dias_semana ?? l.dias ?? null)} | perfil/cargo ${l.perfil_id ?? '-'}/${l.cargo_id ?? '-'} | id ${l.id}`)
}

const { data: feitos } = await s.from('lembretes_feitos').select('*').gte('data', '2026-12-17').order('data', { ascending: false })
console.log('\n=== lembretes_feitos desde 17/12 ===', (feitos ?? []).length)
for (const f of feitos ?? []) console.log(` ${f.data} | lembrete ${String(f.lembrete_id ?? '').slice(0, 8)} | perfil ${String(f.perfil_id ?? '').slice(0, 8)} | ${sp(f.feito_em)} | comprovante ${f.comprovante_url ? 'sim' : 'não'}`)

const { data: perfis } = await s.from('perfis').select('id, nome, ativo').order('nome')
for (const f of feitos ?? []) {
  const p = (perfis ?? []).find((x) => x.id === f.perfil_id)
  const l = (lemb ?? []).find((x) => x.id === f.lembrete_id)
  if (p || l) console.log(`   → ${p?.nome ?? f.perfil_id} · ${l?.titulo ?? l?.descricao ?? f.lembrete_id} (${l?.tipo ?? '-'})`)
}
