// RESSACA DE BLACK FRIDAY — QUEIMA DE ESTOQUE (balcão/PDV).
//
// Cria a promoção "valor direto" com o preço de cada item da lista do dono. NÃO
// mexe em `produtos.preco` (o preço cheio fica guardado; a promoção expira ou é
// apagada e o preço volta). O PDV cobra o preço promocional em QUALQUER tabela
// de preço, porque `descontoDaPromo` desconta a diferença sobre o preço base.
//
// Seguro por padrão: sem --aplicar só MOSTRA o que faria.
//
//   node scripts/aplicar-promo-ressaca.mjs            (simulação, não grava)
//   node scripts/aplicar-promo-ressaca.mjs --aplicar  (grava)
//
// DESFAZER: /painel/promocoes → a promoção → pausar (deixa de valer na hora) ou
// apagar. Nada mais no sistema é alterado por este script.
import fs from 'node:fs'
import path from 'node:path'
import { createClient } from '@supabase/supabase-js'

const APLICAR = process.argv.includes('--aplicar')
const NOME = 'RESSACA DE BLACK FRIDAY — QUEIMA DE ESTOQUE'
const DESCRICAO = 'Queima de estoque de balcão. Preço por item, vale em qualquer tabela de preço.'

// [codigo|null, nome, preco_promocional]
const LISTA = [
  ['10837', "CABO A'GOLD TIPO C IPHONE/LIGHTNING 30W CB102", 8.5],
  [null, 'CABO AUXILIAR P2 X P2 LEHMOX LEY-16', 3.0],
  ['12450', 'CABO DE AUDIO E VIDEO KAPBOM KAP-AV-35', 3.5],
  ['12101', 'CABO HDMI KAPBOM VGA X VGA KAP-DMI-VGA 3M', 8.5],
  ['12439', 'CABO USB INOVA IPHONE/LIGHTNING SAQUINHO 3.1A 1 METRO MD-13478', 2.0],
  ['12551', 'CABO USB INOVA TIPO C 1M HBT-8802', 4.0],
  ['12552', 'CABO USB INOVA TIPO C CX COLORIDA CBO-6092', 5.0],
  ['12438', 'CABO USB INOVA TIPO C SAQUINHO 3.1A 1 METRO MD-13477', 2.0],
  ['12463', 'CABO USB INOVA V8 CBO-6157', 2.2],
  ['12109', 'CABO USB TURBO CARTELADO IPHONE/LIGHTNING 25W', 2.5],
  ['12103', 'CABO USB TURBO CARTELADO TIPO C 25W', 2.0],
  ['12452', 'CAIXA DE SOM/RADIO KAPBOM KA-8910 E', 100.0],
  ['12460', 'CAIXA DE SOM/RADIO KAPBOM KA-8002 C', 20.0],
  ['11376', 'CAMERA INTELIGENTE COM VISOR INOVA MD-12772', 100.0],
  ['12464', 'CARREGADOR COMPLETO TIPO C BASIKE IPHONE/LIGHTNING 27W MD-CAR271A', 17.0],
  ['12462', 'CARREGADOR COMPLETO USB KAPBOM IPHONE/LIGHTNING 5.1A KA-5605-5G', 7.5],
  ['02089', 'CARREGADOR COMPLETO USB TIPO C 20W CAR-2176D', 13.0],
  ['10884', 'CARREGADOR VEICULAR INOVA IPHONE/LIGHTNING 3.4A CAR-3221A', 7.5],
  ['10883', 'CARREGADOR VEICULAR INOVA TIPO C 3.4A CAR-3216C', 7.0],
  ['12440', 'COPO TERMICO 600ML WU-492', 28.0],
  ['03393', 'FONE BLUETOOTH BASIKE TWS BA-FON6694', 39.0],
  ['12435', 'FONE COM FIO INOVA IPHONE/LIGHTNING LE-FON008 (SAQUINHO)', 6.5],
  ['12436', 'FONE COM FIO INOVA TIPO C LE-FON009 (SAQUINHO)', 6.5],
  ['10622', 'FONE COM FIO P2 INOVA SAQUINHO FON-10066/MD-10066 (COM BORRACHINHA)', 2.0],
  ['12461', 'FONE COM FIO P2 KAPBOM SAQUINHO KA-716 (SEM BORRACHINHA)', 3.0],
  ['12107', 'FONE COM FIO P2 KAPBOM SAQUINHO KA-733B (COM BORRACHINHA)', 2.0],
  ['03535', 'FONE SEM FIO BLUETOOTH HEADPHONE KAPBOM KA-960', 30.0],
  ['12451', 'FONE SEM FIO BLUETOOTH HEADPHONE KAPBOM KA-980 GATINHO', 25.0],
  ['12445', 'FONE SEM FIO BLUETOOTH HEADPHONE KAPBOM KA-P9 B', 36.0],
  ['12446', 'FONE SEM FIO BLUETOOTH KAPBOM KA-916 B', 20.0],
  ['11356', 'FONE SEM FIO INOVA MD-11109/FON-11109', 30.0],
  ['11152', 'FONTE ADAPTADOR INOVA AC/DC 3.1A 9V MD-12214/IT-BLUE LE-9000 (VERSÃO FINA)', 6.5],
  ['12447', 'FONTE USB INOVA 2USB CAR-12724', 7.0],
  ['12433', 'GARRAFA TERMICA 800ML LE-WU022', 20.0],
  ['12455', 'KIT TECLADO E MOUSE COM FIO KAPBOM KA-5880', 44.0],
  ['12456', 'KIT TECLADO E MOUSE COM FIO KAPBOM KA-670', 38.0],
  [null, 'LUMINARIA/BASTÃO DE LUZ INOVA MD-13409', 20.0],
  ['744807028252', 'MICROFONE LAPELA SEM FIO BASIKE IPHONE/LIGHTNING BA-MIC00002', 55.0],
  ['12302', 'MOUSE COM FIO LEHMOX LEY-28', 10.0],
  [null, 'MOUSE SEM FIO KAPBOM KA-602', 16.0],
  ['12459', 'POWERBANK BASIKE 20000MAH B-079B', 65.0],
  ['11367', 'RADIO/CAIXA DE SOM COM RELOGIO INOVA RAD-12569', 20.0],
  ['06483', 'RELOGIO SMART WATCH BASIKE S10 ULTRA+', 59.0],
  ['12454', 'REPETIDOR WIFI KAPBOM KA-X338 G', 40.0],
  [null, "TAG RASTREADORA A'GOLD TCD-06A (SOMENTE IOS)", 55.0],
  ['11898', "TAG RASTREADORA A'GOLD TCD-06F (SOMENTE ANDROID)", 55.0],
  ['12355', 'TECLADO COM FIO KAPBOM KA-691', 30.0],
  ['12532', 'TRIPE DE MESA', 21.0],
  ['07615', 'TV BOX MXQ PRO 5G 4K', 90.0],
]

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const hoje = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
const l2 = (n) => (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const norm = (t) => (t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim()

// ── 1. resolver cada linha da lista no cadastro ────────────────────────────
const ativos = []
for (let de = 0; ; de += 1000) {
  const { data, error } = await s.from('produtos')
    .select('id, codigo, nome, preco, preco_custo, ativo').eq('ativo', true).order('id').range(de, de + 999)
  if (error) { console.error('ERRO produtos:', error.message); process.exit(1) }
  ativos.push(...(data ?? []))
  if ((data ?? []).length < 1000) break
}
const porCodigo = new Map(), porNome = new Map()
for (const p of ativos) {
  if (p.codigo) porCodigo.set(String(p.codigo).trim(), [...(porCodigo.get(String(p.codigo).trim()) ?? []), p])
  porNome.set(norm(p.nome), [...(porNome.get(norm(p.nome)) ?? []), p])
}

const itens = []
const problemas = []
for (const [codigo, nome, preco] of LISTA) {
  const achados = codigo ? (porCodigo.get(codigo) ?? []) : (porNome.get(norm(nome)) ?? [])
  if (achados.length !== 1) {
    problemas.push(`${codigo ?? '(sem código)'} ${nome} → ${achados.length} cadastros${achados.length > 1 ? ': ' + achados.map((p) => `${p.codigo ?? '—'} R$${l2(p.preco)}`).join(' / ') : ''}`)
    continue
  }
  itens.push({ produto_id: achados[0].id, codigo, nome: achados[0].nome, preco, atual: Number(achados[0].preco ?? 0) })
}

// ── 2. preço base minimo em cada tabela ativa: se for MENOR que o promo, o PDV
// não desconta (descontoDaPromo exige base > preço promocional) e a promoção
// não muda nada pro cliente daquela tabela.
const { data: tabs } = await s.from('tabelas_preco').select('id, nome, ativa, usa_preco_custo').eq('ativa', true)
const tabelas = (tabs ?? []).filter((t) => !t.usa_preco_custo)
const bases = new Map(itens.map((i) => [i.produto_id, [i.atual]]))
for (const t of tabelas) {
  for (let i = 0; i < itens.length; i += 200) {
    const { data } = await s.from('itens_tabela_preco')
      .select('produto_id, preco').eq('tabela_id', t.id).eq('quantidade_minima', 1)
      .in('produto_id', itens.slice(i, i + 200).map((x) => x.produto_id))
    for (const it of data ?? []) bases.get(it.produto_id)?.push(Number(it.preco))
  }
}
const semDesconto = []
for (const it of itens) {
  const menorBase = Math.min(...(bases.get(it.produto_id) ?? [it.atual]))
  it.semDesconto = menorBase <= it.preco + 0.001
  if (it.semDesconto) semDesconto.push(`${it.codigo ?? '—'} ${it.nome} (menor base ${l2(menorBase)} ≤ promo ${l2(it.preco)})`)
}

// ── 3. promoção já existe? (rodar o script duas vezes não pode duplicar) ───
const { data: existente } = await s.from('promocoes').select('id, nome, ativa, data_inicio, data_fim').eq('nome', NOME).maybeSingle()

console.log(`\n=== RESSACA DE BLACK FRIDAY — ${APLICAR ? 'APLICANDO' : 'SIMULAÇÃO (nada é gravado)'} ===\n`)
console.log(`promoção: "${NOME}"`)
console.log(`tipo: valor_direto (preço por item) · início ${hoje} · sem data de fim · vale em todas as tabelas`)
console.log(`promoção já cadastrada: ${existente ? `sim (id ${existente.id}, ativa=${existente.ativa})` : 'não'}`)
console.log(`itens resolvidos: ${itens.length} de ${LISTA.length}`)
if (problemas.length) { console.log('\n⚠ LINHAS QUE FICARAM DE FORA:'); for (const p of problemas) console.log('   ' + p) }
if (semDesconto.length) { console.log('\n⚠ SEM DESCONTO EFETIVO (preço base já é menor/igual):'); for (const p of semDesconto) console.log('   ' + p) }

console.log('\ncódigo'.padEnd(14) + 'produto'.padEnd(50) + 'preço cheio'.padStart(12) + 'promo'.padStart(10) + 'queda'.padStart(9))
for (const it of itens) {
  console.log(`${(it.codigo ?? '—').padEnd(14)}${it.nome.slice(0, 48).padEnd(50)}${l2(it.atual).padStart(12)}${l2(it.preco).padStart(10)}${(it.atual > 0 ? l2(((it.preco - it.atual) / it.atual) * 100, 1) : '—').padStart(9)}%`)
}

if (!APLICAR) {
  console.log('\nNada gravado. Para aplicar: node scripts/aplicar-promo-ressaca.mjs --aplicar')
  process.exit(0)
}

// ── 4. backup do estado (a promoção em si não altera preço de cadastro) ────
const dir = path.join('docs', 'registros-banco', '2026-12')
fs.mkdirSync(dir, { recursive: true })
const backup = path.join(dir, `promo-ressaca-black-friday-${new Date().toISOString().replace(/[:.]/g, '-')}.json`)
fs.writeFileSync(backup, JSON.stringify({
  quando: new Date().toISOString(), promocao: NOME, hoje,
  itens: itens.map((i) => ({ produto_id: i.produto_id, codigo: i.codigo, nome: i.nome, preco_cadastro: i.atual, preco_promocional: i.preco })),
  antes: existente ?? null,
}, null, 2), 'utf8')
console.log(`\nbackup: ${backup}`)

// ── 5. criar (ou reusar) a promoção ───────────────────────────────────────
let promoId = existente?.id
if (!promoId) {
  const { data, error } = await s.from('promocoes').insert({
    nome: NOME, tipo: 'valor_direto', valor: 0,
    data_inicio: hoje, data_fim: null, descricao: DESCRICAO, ativa: true,
  }).select('id').single()
  if (error) { console.error('ERRO ao criar promoção:', error.message); process.exit(1) }
  promoId = data.id
  console.log(`promoção criada: ${promoId}`)
} else {
  await s.from('promocoes').update({ ativa: true, tipo: 'valor_direto', data_inicio: existente.data_inicio ?? hoje, descricao: DESCRICAO }).eq('id', promoId)
  console.log(`promoção já existia — reativada: ${promoId}`)
}

// ── 6. gravar os itens (substitui o preço dos que já estavam) ─────────────
const rows = itens.map((i) => ({ promocao_id: promoId, produto_id: i.produto_id, preco_promocional: i.preco, quantidade_x: null, quantidade_y: null }))
await s.from('itens_promocao').delete().eq('promocao_id', promoId).in('produto_id', rows.map((r) => r.produto_id))
for (let i = 0; i < rows.length; i += 500) {
  const { error } = await s.from('itens_promocao').insert(rows.slice(i, i + 500))
  if (error) { console.error('ERRO ao gravar itens:', error.message); process.exit(1) }
}

// ── 7. reler do banco para provar que gravou certo ───────────────────────
const { data: prova } = await s.from('itens_promocao').select('produto_id, preco_promocional').eq('promocao_id', promoId)
const gravados = new Map((prova ?? []).map((p) => [p.produto_id, Number(p.preco_promocional)]))
const errados = itens.filter((i) => Math.abs((gravados.get(i.produto_id) ?? -1) - i.preco) > 0.001)
console.log(`\nitens na promoção: ${prova?.length ?? 0}`)
console.log(errados.length === 0 ? 'confere: todo item gravado com o preço da lista ✔' : `⚠ ${errados.length} itens divergentes`)
for (const e of errados) console.log(`   ${e.codigo ?? '—'} ${e.nome}: esperado ${l2(e.preco)}, no banco ${l2(gravados.get(e.produto_id))}`)
console.log('\nCONFIRA no PDV: abrir um destes itens no carrinho e ver o desconto da promoção.')
