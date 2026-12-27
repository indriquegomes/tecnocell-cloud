// READ+WRITE: marca o cliente como "não vender" (aviso interno) com o motivo.
// Grava backup do antes em docs/registros-banco/ antes de mexer. Reversível (DESFAZER).
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const NOME = process.argv[2] ?? 'DR.CELL'
const MOTIVO = process.argv[3] ?? 'DEVOLVEU 27,3% DO QUE COMPROU E DEVE R$ 80,00 HÁ 74 DIAS — NAO VENDER'

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })

const { data: achados, error: e1 } = await s.from('pessoas').select('id, nome, ativo, nao_vender, nao_vender_motivo, permite_fiado, observacoes').ilike('nome', `%${NOME}%`)
if (e1) throw new Error(e1.message)
if (!achados?.length) { console.log(`nenhum cadastro com "${NOME}"`); process.exit(1) }
for (const p of achados) console.log(`achado: ${p.nome} (${p.id}) · nao_vender=${p.nao_vender} · permite_fiado=${p.permite_fiado}`)

const alvo = achados.find((p) => p.nome.trim().toUpperCase() === NOME.trim().toUpperCase()) ?? achados[0]
const backup = {
  quando: new Date().toISOString(),
  motivo_da_acao: `marcar "${alvo.nome}" como não vender: ${MOTIVO}`,
  desfazer: `update pessoas set nao_vender=${alvo.nao_vender ? 'true' : 'false'}, nao_vender_motivo=${alvo.nao_vender_motivo ? `'${alvo.nao_vender_motivo}'` : 'null'} where id='${alvo.id}'`,
  antes: [alvo],
}
const arq = `docs/registros-banco/backup-nao-vender-${alvo.nome.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`
fs.writeFileSync(arq, JSON.stringify(backup, null, 2), 'utf8')
console.log(`backup: ${arq}`)

const { error: e2 } = await s.from('pessoas').update({ nao_vender: true, nao_vender_motivo: MOTIVO }).eq('id', alvo.id)
if (e2) throw new Error(e2.message)

const { data: depois } = await s.from('pessoas').select('nome, nao_vender, nao_vender_motivo').eq('id', alvo.id).single()
console.log(`depois: ${depois.nome} · nao_vender=${depois.nao_vender} · motivo="${depois.nao_vender_motivo}"`)
