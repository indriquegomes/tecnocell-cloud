// ADICIONA O ALMOÇO DE 13:00 ÀS 14:00 NA ESCALA DE TERÇA DA ISABELLA (pedido do dono, 19/12).
//
// Isabella Beatriz Ferreira de Assumpcao (perfil ba49bb9e), Petrópolis: a linha de
// terça (escalas.dia = 2, id a5cb930e) é a única das cinco sem pausa — segunda, quarta,
// sexta e sábado já têm pausa. Entrada 09:00, saída 19:00, pausa 13:00–14:00: o turno
// planejado cai de 10h para 9h.
//
// DRY por padrão; grava com `--aplicar`.
// Uso: node scripts/arquivo/ajustar-escala-isabella-terca-almoco.mjs [--aplicar]
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const APLICAR = process.argv.includes('--aplicar')

const ESCALA = 'a5cb930e-2079-4dd7-ad46-2a7877635a99'
const PAUSA_INICIO = '13:00:00'
const PAUSA_FIM = '14:00:00'
const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']

const { data: antes } = await s.from('escalas').select('*').eq('id', ESCALA).maybeSingle()
if (!antes) { console.error('linha de escala não existe'); process.exit(1) }
const { data: quem } = await s.from('perfis').select('nome').eq('id', antes.perfil_id).maybeSingle()
console.log(`${quem?.nome} — ${DIAS[antes.dia]} — ${antes.entrada} às ${antes.saida}`)
console.log('antes:', JSON.stringify({ pausa_inicio: antes.pausa_inicio, pausa_fim: antes.pausa_fim, ativo: antes.ativo }))
if (antes.pausa_inicio || antes.pausa_fim) { console.log('já tem pausa nesta linha — pare e confira.'); process.exit(1) }

if (!APLICAR) { console.log(`\nDRY RUN — vai gravar pausa ${PAUSA_INICIO} até ${PAUSA_FIM}. Rode com --aplicar.`); process.exit(0) }

const agora = new Date().toISOString()
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-escala-isabella-terca-${agora.replace(/[:.]/g, '-')}.json`
fs.writeFileSync(arquivo, JSON.stringify({
  feitoEm: agora,
  linha_antes: antes,
  DESFAZER: `update escalas set pausa_inicio = null, pausa_fim = null where id = '${ESCALA}'`,
}, null, 1))

const { error } = await s.from('escalas').update({ pausa_inicio: PAUSA_INICIO, pausa_fim: PAUSA_FIM }).eq('id', ESCALA)
if (error) throw new Error('gravar escala: ' + error.message)

const { data: depois } = await s.from('escalas').select('dia, entrada, saida, pausa_inicio, pausa_fim, ativo').eq('id', ESCALA).maybeSingle()
console.log('depois:', JSON.stringify(depois))
console.log('backup + DESFAZER:', arquivo)
