// CORREÇÃO DO AUMENTO DA TABELA 1 (30/12/2026) — o dono disse "as 20 são as top 20
// do app": a marca de PROMOÇÃO TOP 20 do cadastro (`produtos.promocao_top20`), que no
// PDV é a peça que já sai barata e não entra em desconto. Não era "as 20 mais caras".
//
// Duas correções, uma de cada lado:
//   1. as peças da promoção TOP 20 que levaram o aumento de 2,5% VOLTAM ao preço de
//      antes (a promoção não sobe);
//   2. as 20 peças mais caras, que eu tinha deixado de fora por engano, RECEBEM o
//      aumento de 2,5% como as outras do grupo (tabela 2 e varejo junto, só se a
//      escada quebrar).
//
// Usa o backup do lote anterior como fonte do "preço de antes".
// DRY por padrão; `--aplicar` grava. Backup e DESFAZER no JSON.
// Uso: node --env-file=.env.local scripts/arquivo/corrigir-tabela1-top20-30-12.mjs [--aplicar]
import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { problemasDaEscada } from 'file:///C:/Users/usuario/tecnocell-cloud/lib/escada-preco.ts'

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const APLICAR = process.argv.includes('--aplicar')
const brl = (v) => 'R$ ' + (Number(v) || 0).toFixed(2).replace('.', ',')
const FATOR = 1.025
const BACKUP_LOTE = 'docs/registros-banco/2026-12/backup-tabela1-mais-2-5-telas-2026-12-30T17-11-26-128Z.json'

const uuid5 = (nome) => {
  const h = createHash('sha1').update(nome).digest('hex')
  return h.slice(0, 8) + '-' + h.slice(8, 12) + '-5' + h.slice(13, 16) + '-8' + h.slice(17, 20) + '-' + h.slice(20, 32)
}
const r2 = (v) => Math.round(v * 100) / 100
const n = (v) => Number(v ?? 0) || null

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

const { data: tabs, error: eTab } = await s.from('tabelas_preco').select('id, nome')
if (eTab) throw new Error(eTab.message)
const T = Object.fromEntries((tabs ?? []).map((t) => [t.nome, t.id]))

const bk = JSON.parse(fs.readFileSync(BACKUP_LOTE, 'utf8'))
const produtos = await fetchAll(() => s.from('produtos').select('id, nome, promocao_top20').order('id'))
const ehTop20 = new Set(produtos.filter((p) => p.promocao_top20 === true).map((p) => p.id))
const escada = {}
for (const e of await fetchAll(() => s.from('v_produto_precos_escada').select('produto_id, custo, atacado1, atacado2, varejo').order('produto_id'))) escada[e.produto_id] = e

// 1) TOP 20 que levaram o aumento -> volta ao preço de antes
const volta = bk.antes.filter((a) => ehTop20.has(a.produto_id))
// 2) as 20 mais caras que ficaram de fora -> recebem o aumento
const recebe = []
const fica = []
for (const f of bk.foraDoAumento) {
  const e = escada[f.produto_id]
  if (!e) { fica.push({ ...f, motivo: 'sem preços na escada' }); continue }
  const base = { produto_id: f.produto_id, nome: f.nome, custo: n(e.custo), atacado1: n(e.atacado1), atacado2: n(e.atacado2), varejo: n(e.varejo) }
  const a1 = r2(base.atacado1 * FATOR)
  if (problemasDaEscada({ ...base, atacado1: a1 }).length === 0) {
    recebe.push({ ...base, novoAtacado1: a1, novoAtacado2: base.atacado2, novoVarejo: base.varejo, sobeMais: false })
    continue
  }
  const a2 = base.atacado2 ? r2(base.atacado2 * FATOR) : null
  const va = base.varejo ? r2(base.varejo * FATOR) : null
  const tentativa = { ...base, atacado1: a1, atacado2: a2, varejo: va }
  if (problemasDaEscada(tentativa).length === 0) recebe.push({ ...base, novoAtacado1: a1, novoAtacado2: a2, novoVarejo: va, sobeMais: true })
  else fica.push({ ...base, motivo: problemasDaEscada(tentativa).map((x) => x.chave).join(',') })
}

console.log(`Peças com a marca PROMOÇÃO TOP 20 (promocao_top20): ${ehTop20.size}`)
console.log(`Das que levaram o aumento hoje, voltam ao preço de antes: ${volta.length}`)
for (const x of volta.slice(0, 6)) console.log(`   volta: ${x.nome.slice(0, 50).padEnd(50)} tabela 1 ${brl(x.atacado1_depois)} -> ${brl(x.atacado1_antes)}`)
console.log(`\nAs 20 mais caras que ficaram de fora passam a receber o aumento: ${recebe.length}`)
console.log(`  dessas, tabela 2 e varejo sobem junto: ${recebe.filter((x) => x.sobeMais).length}`)
for (const x of recebe.slice(0, 8)) console.log(`   sobe: ${x.nome.slice(0, 44).padEnd(44)} A1 ${brl(x.atacado1)} -> ${brl(x.novoAtacado1)}${x.sobeMais ? ` | A2 ${brl(x.atacado2)} -> ${brl(x.novoAtacado2)} | varejo ${brl(x.varejo)} -> ${brl(x.novoVarejo)}` : ''}`)
if (fica.length) { console.log('\nficam para o dono:'); for (const f of fica) console.log('   ', f.nome, f.motivo) }

if (!APLICAR) { console.log('\nDRY RUN — nada gravado. Rode com --aplicar.'); process.exit(0) }

const agora = new Date().toISOString()
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-corrige-tabela1-top20-${agora.replace(/[:.]/g, '-')}.json`
fs.writeFileSync(arquivo, JSON.stringify({
  feitoEm: agora,
  pedido: 'Correção: as peças da promoção TOP 20 voltam ao preço de antes do aumento de 2,5% da tabela 1; as 20 mais caras, que ficaram de fora por engano, recebem o aumento',
  voltaAoPrecoDeAntes: volta,
  recebemOAumento: recebe,
  ficaParaODono: fica,
  DESFAZER: 'aplicar o inverso: repor itens_tabela_preco.preco e produtos.preco dos produtos de "voltaAoPrecoDeAntes" com os campos *_depois, e dos produtos de "recebemOAumento" com os campos atacado1/atacado2/varejo',
}, null, 1))

const upsert = async (tabelaNome, campoVarejo, campoAtacado2, linhas) => {
  for (let i = 0; i < linhas.length; i += 300) {
    const chunk = linhas.slice(i, i + 300).map((x) => ({
      id: uuid5(`tecnocell:itemtabela:${T[tabelaNome]}:${x.produto_id}`),
      tabela_id: T[tabelaNome],
      produto_id: x.produto_id,
      preco: x[campoVarejo],
      quantidade_minima: 1,
    }))
    const { error } = await s.from('itens_tabela_preco').upsert(chunk, { onConflict: 'tabela_id,produto_id,quantidade_minima' })
    if (error) { console.error('erro no lote', tabelaNome, i, error.message); process.exit(1) }
  }
  console.log(`tabela ${tabelaNome}: ${linhas.length} gravados`)
}

// 1) volta ao preço de antes (TOP 20)
await upsert('ATACADO1', 'atacado1_antes', null, volta)
// 2) as 20 mais caras recebem o aumento
await upsert('ATACADO1', 'novoAtacado1', null, recebe)
await upsert('ATACADO2', 'novoAtacado2', null, recebe)
await upsert('VAREJO', 'novoVarejo', null, recebe)
let prods = 0
for (const x of recebe.filter((y) => y.sobeMais && y.novoVarejo !== y.varejo)) {
  const { error } = await s.from('produtos').update({ preco: x.novoVarejo, updated_at: agora }).eq('id', x.produto_id)
  if (error) { console.error('erro em produtos.preco', x.produto_id, error.message); process.exit(1) }
  prods++
}
console.log(`produtos.preco: ${prods} gravados | backup + DESFAZER: ${arquivo}`)
const { count } = await s.from('v_escada_pendente').select('produto_id', { count: 'exact', head: true })
console.log('Pendentes na escada agora:', count)
