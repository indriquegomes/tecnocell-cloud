import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import { resolverPixDoDia } from '@/lib/pix-do-dia'
const env = Object.fromEntries(fs.readFileSync('.env.local','utf8').split(/\r?\n/).filter(l=>l.includes('=')&&!l.trim().startsWith('#')).map(l=>[l.slice(0,l.indexOf('=')).trim(), l.slice(l.indexOf('=')+1).trim().replace(/^["\x27]|["\x27]$/g,'')]))
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const brl = (n) => (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const CAIXA = 'cff758a3-78a3-421c-b831-a3dd0dc9734f'
const { data: c } = await s.from('caixas').select('id, aberto_em, loja_id').eq('id', CAIXA).maybeSingle()
const d = await resolverPixDoDia(s, c.loja_id, c.aberto_em)
let tot = 0
for (const x of d) { tot += x.total; console.log(`${x.propria ? '[conta nossa]' : x.fornecedorId ? '[fornecedor]' : '[nao id]'} ${x.nome} | R$ ${brl(x.total)} | ${x.comprovantes} comprovantes${x.fornecedorNome ? ' -> '+x.fornecedorNome : ''}`) }
console.log('TOTAL comprovantes validos (regua do fechamento): R$', brl(tot))
const { data: vendas } = await s.from('vendas').select('id, numero, status').eq('caixa_id', CAIXA).eq('status','concluida')
const ids = (vendas ?? []).map(v=>v.id); let pixV = 0
for (let i=0;i<ids.length;i+=100){ const { data } = await s.from('pagamentos_venda').select('valor, status, formas_pagamento(tipo)').in('venda_id', ids.slice(i,i+100)); for (const p of data ?? []) if (p.status==='pago' && p.formas_pagamento?.tipo==='pix') pixV += Number(p.valor) }
const { data: movs } = await s.from('movimentos_caixa').select('*').eq('caixa_id', CAIXA)
const rf = (movs ?? []).filter(m=>m.tipo==='recebimento' && String(m.forma_pagamento??'').toLowerCase().includes('pix')).reduce((t,m)=>t+Number(m.valor),0)
const ref = (movs ?? []).filter(m=>m.tipo==='reforco' && String(m.forma_pagamento??'').toLowerCase().includes('pix')).reduce((t,m)=>t+Number(m.valor),0)
const ret = (movs ?? []).filter(m=>m.tipo==='retirada' && String(m.forma_pagamento??'').toLowerCase().includes('pix')).reduce((t,m)=>t+Number(m.valor),0)
console.log('sistema PIX: vendas', brl(pixV), '+ receb', brl(rf), '+ reforco', brl(ref), '- retiradas', brl(ret), '=', brl(pixV+rf+ref-ret))
