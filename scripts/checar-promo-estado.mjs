// Só leitura: estado das promoções agora + o produto duplicado + tabelas de preço.
// Uso: node scripts/checar-promo-estado.mjs
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const hoje = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
console.log('hoje (SP):', hoje)

const { data: promos } = await s.from('promocoes').select('id, nome, tipo, ativa, data_inicio, data_fim, categoria, created_at').order('created_at', { ascending: false })
console.log('\n--- promoções cadastradas ---')
for (const p of promos ?? []) {
  const viva = p.ativa && (!p.data_inicio || p.data_inicio <= hoje) && (!p.data_fim || p.data_fim >= hoje)
  const { count } = await s.from('itens_promocao').select('id', { count: 'exact', head: true }).eq('promocao_id', p.id)
  console.log(`${viva ? '● VIVA  ' : '○ parada'} ${String(p.tipo).padEnd(18)} ${p.data_inicio ?? '     —    '} → ${p.data_fim ?? '     —    '}  itens=${String(count ?? 0).padStart(4)}  ${p.nome}`)
}

console.log('\n--- duplicados: MOUSE COM FIO LEHMOX LEY-28 ---')
const { data: dups } = await s.from('produtos').select('id, codigo, nome, preco, preco_custo, ativo, created_at').ilike('nome', '%LEY-28%')
for (const d of dups ?? []) {
  const { data: est } = await s.from('estoque').select('quantidade, deposito_id').eq('produto_id', d.id)
  const qtd = (est ?? []).reduce((a, e) => a + Number(e.quantidade ?? 0), 0)
  console.log(`${d.ativo ? 'ativo ' : 'inativo'} ${String(d.codigo ?? '—').padEnd(8)} preco=${String(d.preco).padStart(7)} custo=${String(d.preco_custo).padStart(7)} estoque=${qtd}  ${d.nome}  (${d.created_at?.slice(0, 10)})`)
}

console.log('\n--- tabelas de preço (o que pode sobrepor o preço do cadastro) ---')
const { data: tabs, error: eTabs } = await s.from('tabelas_preco').select('*').order('nome')
if (eTabs) console.log('ERRO tabelas_preco:', eTabs.message)
for (const t of tabs ?? []) {
  const { count } = await s.from('itens_tabela_preco').select('id', { count: 'exact', head: true }).eq('tabela_id', t.id)
  const { count: clientes } = await s.from('pessoas').select('id', { count: 'exact', head: true }).eq('tabela_preco_id', t.id)
  console.log(`${t.ativa ? 'ativa ' : '      '} ${String(t.nome).padEnd(24)} itens=${String(count ?? 0).padStart(4)} clientes=${String(clientes ?? 0).padStart(3)} custo=${t.usa_preco_custo ? 'sim' : 'não'} ${t.data_inicio ?? '—'} → ${t.data_fim ?? '—'}  cols=${Object.keys(t).filter((k) => /prec|percent|markup|desconto/i.test(k)).join(',')}`)
}
