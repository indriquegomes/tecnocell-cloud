import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import { resolverPixDoDia } from '@/lib/pix-do-dia'
const env = Object.fromEntries(fs.readFileSync('.env.local','utf8').split(/\r?\n/).filter(l=>l.includes('=')&&!l.trim().startsWith('#')).map(l=>[l.slice(0,l.indexOf('=')).trim(), l.slice(l.indexOf('=')+1).trim().replace(/^["\x27]|["\x27]$/g,'')]))
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const brl = (n) => (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const { data: c } = await s.from('caixas').select('id, aberto_em, loja_id').eq('id','79c0c226-331d-45f6-a9ac-d4f9af1ce3a3').maybeSingle()
const d = await resolverPixDoDia(s, c.loja_id, c.aberto_em)
let tot = 0
for (const x of d) { tot += x.total; console.log(`${x.propria ? '[conta nossa]' : x.fornecedorId ? '[fornecedor]' : '[nao id]'} ${x.nome} | R$ ${brl(x.total)} | ${x.comprovantes} comprovantes${x.fornecedorNome ? ' -> ' + x.fornecedorNome : ''}`) }
console.log('TOTAL dos comprovantes validos:', brl(tot))
console.log('PIX no caixa (vendas 2.220,50 + fiado 5.679,00):', brl(7899.5))
console.log('diferenca (comprovantes - caixa):', brl(tot - 7899.5))
