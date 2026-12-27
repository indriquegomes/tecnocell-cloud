import fs from "node:fs"
import { resolverPixDoDia } from "@/lib/pix-do-dia"
import { createClient } from "@supabase/supabase-js"
const env = Object.fromEntries(fs.readFileSync(".env.local","utf8").split(/\r?\n/).filter(l=>l.includes("=")&&!l.trim().startsWith("#")).map(l=>[l.slice(0,l.indexOf("=")).trim(), l.slice(l.indexOf("=")+1).trim().replace(/^["']|["']$/,"")]))
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const CAIXA = "b748c1d0-7a13-43a0-b442-e7dcec08e29c"
const { data: c } = await s.from("caixas").select("aberto_em, loja_id, status").eq("id", CAIXA).maybeSingle()
console.log("caixa:", JSON.stringify(c))
const d = await resolverPixDoDia(s, c.loja_id, c.aberto_em)
for (const x of d) console.log(`  ${x.nome} | R$ ${x.total.toFixed(2)} | ${x.comprovantes} comprovantes | conta propria: ${x.propria} | fornecedor: ${x.fornecedorNome ?? "—"}`)