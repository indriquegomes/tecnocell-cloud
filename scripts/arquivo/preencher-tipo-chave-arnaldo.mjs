// FECHA O ÚNICO CADASTRO QUE FALTAVA PADRÃO (qa-invariantes, régua 16):
//
// pessoa_chaves_pix a5b0f4dc-2381-4a37-84f1-2c56d96b01a4 é a linha de NOME no
// comprovante do ARNALDO RIBEIRO TAVARES FILHO (ficha ARNALDO MOTOBOY,
// 6514946c315710559f6efeb6): chave nula e tipo nulo. As outras 19 linhas sem
// chave usam o tipo "Nome no comprovante". Preenche o tipo.
//
// DRY por padrão; grava com `--aplicar`.
// Uso: node scripts/arquivo/preencher-tipo-chave-arnaldo.mjs [--aplicar]
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const APLICAR = process.argv.includes('--aplicar')

const LINHA = 'a5b0f4dc-2381-4a37-84f1-2c56d96b01a4'
const TIPO = 'Nome no comprovante'

const { data: antes } = await s.from('pessoa_chaves_pix').select('*').eq('id', LINHA).maybeSingle()
console.log('linha:', JSON.stringify(antes))
const { data: tipos } = await s.from('pessoa_chaves_pix').select('tipo').is('chave', null)
const contagem = {}
for (const t of tipos ?? []) contagem[t.tipo ?? 'null'] = (contagem[t.tipo ?? 'null'] ?? 0) + 1
console.log('tipos usados nas linhas sem chave:', JSON.stringify(contagem))

if (!antes) { console.error('linha não existe — nada a fazer.'); process.exit(1) }
if (antes.tipo) { console.log('já tem tipo:', antes.tipo, '— nada a fazer.'); process.exit(0) }

if (!APLICAR) { console.log('\nDRY RUN — rode com --aplicar.'); process.exit(0) }

const agora = new Date().toISOString()
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-tipo-chave-arnaldo-${agora.replace(/[:.]/g, '-')}.json`
fs.writeFileSync(arquivo, JSON.stringify({
  feitoEm: agora,
  linha_antes: antes,
  DESFAZER: `update pessoa_chaves_pix set tipo = null where id = '${LINHA}'`,
}, null, 1))

const { error } = await s.from('pessoa_chaves_pix').update({ tipo: TIPO }).eq('id', LINHA)
if (error) throw new Error('gravar tipo: ' + error.message)

const { data: depois } = await s.from('pessoa_chaves_pix').select('id, chave, tipo, favorecido').eq('id', LINHA).maybeSingle()
console.log('\ndepois:', JSON.stringify(depois))
console.log('backup + DESFAZER:', arquivo)
