#!/usr/bin/env node
// Cria (ou recria) a promoção de VENDA CASADA do cabo + carregador.
//
//   conjunto: CABO USB INOVA TIPO C SAQUINHO 3.1A 1 METER MD-13477 (cód 12438)
//           + CARREGADOR COMPLETO TIPO C BASIKE 27W MD-CAR271A (cód 12464)
//   faixas (contam CONJUNTOS): 1 conjunto = R$ 19,00 · 10 conjuntos = R$ 18,70
//
// Só mexe em promocoes / itens_promocao / faixas_promocao. Nenhum produto é
// alterado e nenhuma outra promoção é tocada (a RESSACA DE BLACK FRIDAY segue).
// O preço do conjunto vale nas DUAS lojas: sem linha em promocao_tabelas.
//
// Uso: node scripts/criar-promocao-venda-casada.mjs
import fs from 'node:fs'
import path from 'node:path'
import { createClient } from '@supabase/supabase-js'

const RAIZ = path.resolve(import.meta.dirname, '..')
const txt = fs.readFileSync(path.join(RAIZ, '.env.local'), 'utf8')
const get = (k) => { const m = txt.match(new RegExp('^' + k + '=(.*)$', 'm')); return m ? m[1].trim().replace(/^["']|["']$/g, '') : null }
const sb = createClient(get('NEXT_PUBLIC_SUPABASE_URL'), get('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } })

const NOME = 'CABO + CARREGADOR — VENDA CASADA'
const CODIGOS = ['12438', '12464']
const FAIXAS = [
  { quantidade_minima: 1, preco: 19.0 },   // abaixo de 10 conjuntos
  { quantidade_minima: 10, preco: 18.7 },  // 10 conjuntos ou mais
]
// Início é o dia de hoje em São Paulo (o servidor roda em UTC).
const HOJE = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })

async function limpar(nome) {
  const { data } = await sb.from('promocoes').select('id').eq('nome', nome)
  for (const p of data ?? []) {
    await sb.from('itens_promocao').delete().eq('promocao_id', p.id)
    await sb.from('faixas_promocao').delete().eq('promocao_id', p.id)
    await sb.from('promocoes').delete().eq('id', p.id)
  }
}

const { data: produtos, error: eProd } = await sb
  .from('produtos').select('id, nome, codigo, preco, preco_custo').in('codigo', CODIGOS)
if (eProd) { console.error('ERRO ao ler produtos:', eProd.message); process.exit(1) }
const faltando = CODIGOS.filter((c) => !(produtos ?? []).some((p) => p.codigo === c))
if (faltando.length > 0) { console.error('ERRO: produto não encontrado pelo código:', faltando.join(', ')); process.exit(1) }

await limpar(NOME)
const { data: promo, error: ePromo } = await sb.from('promocoes').insert({
  nome: NOME,
  tipo: 'venda_casada',
  valor: 0,
  data_inicio: HOJE,
  data_fim: null,        // sem prazo
  ativa: true,
  descricao: 'Cabo tipo C 12438 + carregador CAR271A juntos: R$ 19,00 o par. A partir de 10 pares, R$ 18,70 o par. Vale nas duas lojas.',
}).select('id').single()
if (ePromo) { console.error('ERRO promo:', ePromo.message); process.exit(1) }

const { error: eItens } = await sb.from('itens_promocao').insert(
  (produtos ?? []).map((p) => ({ promocao_id: promo.id, produto_id: p.id, preco_promocional: 0 })),
)
if (eItens) { console.error('ERRO itens:', eItens.message); process.exit(1) }

const { error: eFaixas } = await sb.from('faixas_promocao').insert(
  FAIXAS.map((f) => ({ promocao_id: promo.id, quantidade_minima: f.quantidade_minima, preco: f.preco })),
)
if (eFaixas) { console.error('ERRO faixas:', eFaixas.message); process.exit(1) }

const brl = (v) => 'R$ ' + Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const custo = (produtos ?? []).reduce((s, p) => s + Number(p.preco_custo ?? 0), 0)
const par = (produtos ?? []).reduce((s, p) => s + Number(p.preco ?? 0), 0)

console.log(`Promoção "${NOME}" criada (id ${promo.id}) — início ${HOJE}, sem prazo, ativa.`)
console.log('Conjunto:')
for (const p of produtos ?? []) console.log(`  ${p.codigo}  ${p.nome}  tabela ${brl(p.preco)}  custo ${brl(p.preco_custo ?? 0)}`)
console.log(`Par no preço de tabela: ${brl(par)} · custo do par: ${brl(custo)}`)
for (const f of FAIXAS) console.log(`  ${f.quantidade_minima} conjunto(s)+ → ${brl(f.preco)} o par · margem ${brl(f.preco - custo)}`)

// Confere se algum preço promocional avulso (valor_direto) pega esses produtos hoje:
// o conjunto MANDA na linha, mas é bom saber que existe sobreposição.
const { data: outras } = await sb.from('itens_promocao')
  .select('promocao_id, produto_id, preco_promocional, promocoes!inner(nome, tipo, ativa)')
  .in('produto_id', (produtos ?? []).map((p) => p.id))
  .eq('promocoes.ativa', true)
  .neq('promocao_id', promo.id)
for (const o of outras ?? []) {
  const pr = o.promocoes
  console.log(`AVISO: ${pr?.nome} (${pr?.tipo}) também pega este produto por ${brl(o.preco_promocional ?? 0)} — o conjunto manda quando fecha par.`)
}
