// DESATIVA TODAS AS PROMOÇÕES (30/12/2026) — ordem do dono: "pode desativar todas
// as promoções e pôr os itens no seu devido lugar e valor".
//
// Desligar a promoção (promocoes.ativa = false) devolve cada item ao preço que já
// está na tabela de preço: é o "devido valor". Nada é apagado — faixas, itens e
// vínculos de tabela ficam guardados para religar quando o dono quiser.
//
// Backup com as promoções, as faixas, os itens e os vínculos de tabela.
// DRY por padrão; `--aplicar` grava. Backup e DESFAZER no JSON.
// Uso: node --env-file=.env.local scripts/arquivo/desativar-promocoes-30-12.mjs [--aplicar]
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const APLICAR = process.argv.includes('--aplicar')
const hoje = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date())

const fetchAll = async (q) => {
  let from = 0, out = []
  for (;;) {
    const { data, error } = await q().range(from, from + 999)
    if (error) throw new Error(error.message)
    if (!data?.length) break
    out = out.concat(data)
    if (data.length < 1000) break
    from += 1000
  }
  return out
}

const { data: promos, error } = await s.from('promocoes').select('*').order('nome')
if (error) throw new Error(error.message)
const faixas = await fetchAll(() => s.from('faixas_promocao').select('*').order('id'))
const itens = await fetchAll(() => s.from('itens_promocao').select('*').order('id'))
const tabelas = await fetchAll(() => s.from('promocao_tabelas').select('*').order('promocao_id'))

const vivas = (promos ?? []).filter((p) => p.ativa && (!p.data_inicio || String(p.data_inicio) <= hoje) && (!p.data_fim || String(p.data_fim) >= hoje))
const ativas = (promos ?? []).filter((p) => p.ativa)

console.log(`Promoções cadastradas: ${(promos ?? []).length} | ativas: ${ativas.length} | valendo hoje (${hoje}): ${vivas.length}`)
for (const p of promos ?? []) {
  const nItens = itens.filter((i) => i.promocao_id === p.id).length
  const nFaixas = faixas.filter((f) => f.promocao_id === p.id).length
  const vivo = p.ativa && (!p.data_inicio || String(p.data_inicio) <= hoje) && (!p.data_fim || String(p.data_fim) >= hoje)
  console.log(`   ${p.ativa ? 'ativa  ' : 'inativa'}${vivo ? ' (valendo hoje)' : '             '} | ${p.nome} | ${p.tipo} | ${nItens} itens | ${nFaixas} faixas | ${String(p.data_inicio ?? '-')} a ${String(p.data_fim ?? '-')}`)
}
console.log('\nAo desligar, o que muda na tela:')
for (const p of vivas) {
  const nItens = itens.filter((i) => i.promocao_id === p.id).length
  const fx = faixas.filter((f) => f.promocao_id === p.id).map((f) => `${f.quantidade_minima} un a R$ ${Number(f.preco).toFixed(2).replace('.', ',')}`).join(', ')
  console.log(`   ${p.nome}: ${nItens} itens${fx ? ` — faixas: ${fx}` : ''}`)
}

if (!APLICAR) { console.log('\nDRY RUN — nada gravado. Rode com --aplicar.'); process.exit(0) }

const agora = new Date().toISOString()
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-desativar-promocoes-${agora.replace(/[:.]/g, '-')}.json`
fs.writeFileSync(arquivo, JSON.stringify({
  feitoEm: agora,
  pedido: 'Desativar todas as promoções: os itens voltam ao preço da tabela',
  promocoes: promos,
  faixasPromocao: faixas,
  itensPromocao: itens,
  promocaoTabelas: tabelas,
  DESFAZER: 'update promocoes set ativa = true where id in (...): os ids e o estado de antes estão em "promocoes" (campo ativa)',
}, null, 0))

const ids = (promos ?? []).filter((p) => p.ativa).map((p) => p.id)
if (ids.length) {
  const { error: e1 } = await s.from('promocoes').update({ ativa: false }).in('id', ids)
  if (e1) { console.error('erro ao desativar', e1.message); process.exit(1) }
}
console.log(`\npromoções desativadas: ${ids.length} | backup + DESFAZER: ${arquivo}`)
const { count } = await s.from('promocoes').select('id', { count: 'exact', head: true }).eq('ativa', true)
console.log('promoções ativas agora:', count)
