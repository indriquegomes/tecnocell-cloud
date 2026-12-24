import fs from "node:fs"
import { createClient } from "@supabase/supabase-js"
import { abaterNaDivida } from "@/lib/abater-divida"
const env = Object.fromEntries(fs.readFileSync(".env.local","utf8").split(/\r?\n/).filter(l=>l.includes("=")&&!l.trim().startsWith("#")).map(l=>[l.slice(0,l.indexOf("=")).trim(), l.slice(l.indexOf("=")+1).trim().replace(/^["']|["']$/,"")]))
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const APLICAR = process.argv.includes("--aplicar")
const ZL = "6537e9a5252e1067daf498a3", LOJA = "e41aa9ea-820d-44d2-a04a-2e4efc8b0946", VALOR = 141.5
const { data: antes } = await s.from("lancamentos").select("id, descricao, valor, data_vencimento").eq("pessoa_id", ZL).eq("tipo","pagar").eq("status","pendente").eq("loja_id", LOJA).gt("valor", 0).order("data_vencimento")
console.log("notas pendentes da ZL em Petropolis:", JSON.stringify(antes))
if (!APLICAR) { console.log("DRY — rode com --aplicar"); process.exit(0) }
const agora = new Date().toISOString()
fs.mkdirSync("docs/registros-banco/2026-12", { recursive: true })
const arq = `docs/registros-banco/2026-12/backup-abater-zl-141-50-${agora.replace(/[:.]/g,"-")}.json`
fs.writeFileSync(arq, JSON.stringify({ feitoEm: agora, notas_antes: antes ?? [], DESFAZER: "devolver 141,50 à nota mais antiga da ZL de Petrópolis (o abatimento encolheu o valor dela)" }, null, 1))
const r = await abaterNaDivida(s, "ZL", LOJA, VALOR, "Crédito de PIX do cliente — ZL (fechamento de caixa, Petrópolis 23/12)", "PIX do cliente ao fornecedor", ZL)
console.log("resultado:", JSON.stringify(r))
const { data: depois } = await s.from("lancamentos").select("id, descricao, valor").eq("pessoa_id", ZL).eq("tipo","pagar").eq("status","pendente").eq("loja_id", LOJA).gt("valor", 0).order("data_vencimento")
console.log("notas pendentes agora:", JSON.stringify(depois))
console.log("backup:", arq)