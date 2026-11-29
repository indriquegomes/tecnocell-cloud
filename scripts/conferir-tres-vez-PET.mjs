import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local','utf8').split(/\r?\n/).filter(l=>l.includes('=')&&!l.trim().startsWith('#')).map(l=>[l.slice(0,l.indexOf('=')).trim(), l.slice(l.indexOf('=')+1).trim().replace(/^["']|["']$/g,'')]))
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth:{persistSession:false} })
const brl=(n)=>(Number(n)||0).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})
const P=1000
async function tudo(q){const o=[];for(let i=0;i<400000;i+=P){const {data,error}=await q(i,i+P-1);if(error)throw new Error(error.message);if(!data?.length)break;o.push(...data);if(data.length<P)break}return o}
async function tudoIn(ids, make, chunk=200){const o=[];for(let i=0;i<ids.length;i+=chunk){const c=ids.slice(i,i+chunk);o.push(...await tudo((a,b)=>make(c,a,b)))}return o}
const LOJA='e41aa9ea-820d-44d2-a04a-2e4efc8b0946'
const { data: deps } = await s.from('depositos').select('id').eq('loja_id', LOJA)
const depIds = (deps??[]).map(d=>d.id)

// A) total de devoluções no mês (fonte: tabela devolucoes) e quanto é sem_reembolso
const devs = await tudo((f,t)=>s.from('devolucoes').select('id, valor_total, tipo_credito, created_at, pessoa_nome').gte('created_at','2026-11-01T00:00:00-03:00').lt('created_at','2026-12-01T00:00:00-03:00').in('deposito_id', depIds).order('created_at').range(f,t))
const totalDev = devs.reduce((t,d)=>t+Number(d.valor_total||0),0)
const semReemb = devs.filter(d=>d.tipo_credito==='sem_reembolso').reduce((t,d)=>t+Number(d.valor_total||0),0)
console.log('=== CONFERÊNCIA A — devoluções de novembro (Petrópolis) ===')
console.log(`  soma de TODAS as devoluções do mês (tela Devoluções): R$ ${brl(totalDev)}  (${devs.length} devoluções)`)
console.log(`  das quais SEM reembolso (não sai da venda) ..........: R$ ${brl(semReemb)}`)
console.log(`  logo, sai da receita ................................: R$ ${brl(totalDev - semReemb)}`)
console.log('  o DRE tem que mostrar esse mesmo número na linha "(−) Devoluções".')

// B) amostra: 3 devoluções para conferir peça por peça
console.log('\n=== CONFERÊNCIA B — 3 devoluções para abrir e conferir ===')
const amostra = [devs[5], devs[Math.floor(devs.length/2)], devs[devs.length-3]].filter(Boolean)
for (const d of amostra) {
  const { data: its } = await s.from('itens_devolucao').select('nome, quantidade, total_item, status_produto').eq('devolucao_id', d.id)
  console.log(`  ${(d.created_at??'').slice(0,10)} · ${d.pessoa_nome} · R$ ${brl(d.valor_total)} · ${d.tipo_credito} (${(d.created_at??'').slice(11,16)})`)
  for (const i of its ?? []) console.log(`      ${i.quantidade}× ${String(i.nome).slice(0,54)} — R$ ${brl(i.total_item)} · destino: ${i.status_produto}`)
}

// C) dinheiro recebido x vendas à vista (o que ele vê no extrato)
const { data: cxs } = await s.from('caixas').select('id').eq('loja_id', LOJA)
const caixas = (cxs??[]).map(c=>c.id)
const movs = await tudo((f,t)=>s.from('movimentos_caixa').select('tipo, valor, forma_pagamento').in('caixa_id', caixas).gte('created_at','2026-11-01T00:00:00-03:00').lt('created_at','2026-12-01T00:00:00-03:00').order('id').range(f,t))
const rec = movs.filter(m=>m.tipo==='recebimento')
const porForma = {}
for (const m of rec) { const k = (m.forma_pagamento??'?').trim(); porForma[k]=(porForma[k]??0)+Number(m.valor||0) }
console.log('\n=== CONFERÊNCIA C — dinheiro que os clientes vieram pagar (fiado) ===')
for (const [k,v] of Object.entries(porForma).sort((a,b)=>b[1]-a[1])) console.log(`  ${k.padEnd(12)} R$ ${brl(v)}`)
console.log(`  TOTAL              R$ ${brl(Object.values(porForma).reduce((a,b)=>a+b,0))}`)
console.log('  o PIX dessa lista tem que aparecer no extrato do PagBank do mês.')