import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local','utf8').split(/\r?\n/).filter(l=>l.includes('=')&&!l.trim().startsWith('#')).map(l=>[l.slice(0,l.indexOf('=')).trim(), l.slice(l.indexOf('=')+1).trim().replace(/^["']|["']$/g,'')]))
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth:{persistSession:false} })
const brl=(n)=>(Number(n)||0).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})
const P=1000
async function tudo(q){const o=[];for(let i=0;i<400000;i+=P){const {data,error}=await q(i,i+P-1);if(error)throw new Error(error.message);if(!data?.length)break;o.push(...data);if(data.length<P)break}return o}
const MERC=/mercadoria|fornecedor\s*\/?\s*mercadoria|fonecedor/i
const { data: lojas } = await s.from('lojas').select('id, nome')
const hoje = '2026-11-24'
let totalGeral = 0, atrasadoGeral = 0
for (const loja of lojas ?? []) {
  const pend = await tudo((f,t)=>s.from('lancamentos').select('pessoa_nome, pessoa_id, valor, valor_pago, categoria, data_vencimento, descricao, status').eq('tipo','pagar').neq('status','pago').neq('status','cancelado').eq('loja_id', loja.id).order('id').range(f,t))
  const merc = pend.filter(l=>MERC.test(l.categoria??''))
  const porFornecedor = {}
  let total = 0, atrasado = 0
  for (const l of merc) {
    const saldo = Math.max(0, Number(l.valor||0) - Number(l.valor_pago||0))
    if (saldo <= 0.005) continue
    const k = (l.pessoa_nome ?? '(sem nome)').trim()
    const v = (l.data_vencimento??'').slice(0,10) < hoje
    porFornecedor[k] = porFornecedor[k] ?? { saldo: 0, n: 0, vencido: 0 }
    porFornecedor[k].saldo += saldo
    porFornecedor[k].n++
    if (v) porFornecedor[k].vencido += saldo
    total += saldo
    if (v) atrasado += saldo
  }
  totalGeral += total; atrasadoGeral += atrasado
  console.log(`\n=== ${loja.nome} — dívida de MERCADORIA ===`)
  console.log(`  total em aberto: R$ ${brl(total)}   · vencido: R$ ${brl(atrasado)}`)
  for (const [nome, v] of Object.entries(porFornecedor).sort((a,b)=>b[1].saldo-a[1].saldo).slice(0,8)) {
    console.log(`  ${nome.slice(0,36).padEnd(36)} R$ ${brl(v.saldo).padStart(11)}  (${v.n} nota(s)${v.vencido>0 ? ` · vencido R$ ${brl(v.vencido)}` : ''})`)
  }
}
// quanto saiu para fornecedor em novembro (pago)
const pagos = await tudo((f,t)=>s.from('lancamentos').select('valor, valor_pago, categoria, data_pagamento').eq('tipo','pagar').eq('status','pago').gte('data_pagamento','2026-11-01T00:00:00-03:00').lt('data_pagamento','2026-12-01T00:00:00-03:00').order('id').range(f,t))
const pagoForn = pagos.filter(l=>MERC.test(l.categoria??'')).reduce((t,l)=>t+Number(l.valor_pago ?? l.valor ?? 0),0)
console.log(`\n=== PAGO A FORNECEDOR EM NOVEMBRO: R$ ${brl(pagoForn)} ===`)
console.log(`\n=== TOTAL (duas lojas) ===`)
console.log(`  dívida de mercadoria em aberto: R$ ${brl(totalGeral)}   · vencido: R$ ${brl(atrasadoGeral)}`)