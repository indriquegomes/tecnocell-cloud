// SÓ LÊ. Procura onde as fichas duplicadas aparecem (lançamentos, vendas, créditos,
// chaves, catálogo, pedidos, encomendas, OS, devoluções...).
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })

const ALVOS = {
  'inova (cópia inativa)': '0dcb7839-1dc6-408d-86c6-b4f4fb7811eb',
  'inova (ativo)': '63fcac1fb418e8b1b3a3471e',
  'wallace (inativa)': '6974ea0bcc09e67eafe4af04idpessoa',
  'wallace (ativa)': '6a450c0ed1749f509fa2e32fidpessoa',
  'nova opcao (com CPF)': '64405b14db7f4d921e14a325idpessoa',
  'nova opcao (sem CPF)': '6a89cdc7e32e91a0d9549656idpessoa',
}
const TABELAS = ['lancamentos', 'vendas', 'creditos_clientes', 'pessoa_chaves_pix', 'catalogo_app', 'pedidos_app', 'os', 'encomendas', 'devolucoes', 'notas_entrada', 'clientes_app', 'autorizacao_clientes', 'pedidos', 'orcamentos', 'trocas', 'mensagens', 'pix_periodos']

for (const [rotulo, id] of Object.entries(ALVOS)) {
  const achados = []
  for (const t of TABELAS) {
    const { count, error } = await s.from(t).select('*', { count: 'exact', head: true }).eq('pessoa_id', id)
    if (error) continue   // tabela não existe ou não tem pessoa_id
    if ((count ?? 0) > 0) achados.push(`${t}: ${count}`)
  }
  console.log(`${rotulo.padEnd(22)} ${id} → ${achados.length ? achados.join(', ') : 'NADA'}`)
}
