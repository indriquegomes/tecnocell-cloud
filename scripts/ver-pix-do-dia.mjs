// Mostra o que o bot vai mandar como PIX de cada loja: a escolha gravada em
// `configuracoes` (`pix_do_dia:<loja_id>`) e a chave que essa escolha resolve.
// Só lê. Uso: node scripts/ver-pix-do-dia.mjs [slug]
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]),
)
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })

const LOJAS = { petropolis: 'e41aa9ea-820d-44d2-a04a-2e4efc8b0946', teresopolis: '81791d01-dc4a-485c-bbb8-f2b4cda6731c' }
const filtro = process.argv[2]

for (const [slug, id] of Object.entries(LOJAS)) {
  if (filtro && filtro !== slug) continue
  console.log(`\n=== ${slug} ===`)
  const cfg = await db.from('configuracoes').select('valor').eq('chave', `pix_do_dia:${id}`).maybeSingle()
  const escolha = cfg.data?.valor
  console.log('pix_do_dia:', escolha ? JSON.stringify(escolha, null, 2) : '(nenhum -> usa a conta da loja)')
  if (escolha?.opcao_id) {
    const [tipo, refId] = String(escolha.opcao_id).split(':')
    let resolvido = null
    if (tipo === 'conta') {
      const r = await db.from('contas').select('nome, chave_pix, titular, ativa').eq('id', refId).maybeSingle()
      resolvido = r.data && { nome: r.data.nome, chave: r.data.chave_pix, titular: r.data.titular, ativa: r.data.ativa }
    } else if (tipo === 'chave') {
      const r = await db.from('pessoa_chaves_pix').select('chave, favorecido, banco, ativo').eq('id', refId).maybeSingle()
      resolvido = r.data && { chave: r.data.chave, favorecido: r.data.favorecido, banco: r.data.banco, ativo: r.data.ativo }
    } else if (tipo === 'pessoa') {
      const r = await db.from('pessoas').select('nome, chave_pix').eq('id', refId).maybeSingle()
      resolvido = r.data && { nome: r.data.nome, chave: r.data.chave_pix }
    }
    console.log('resolvido agora:', JSON.stringify(resolvido))
  }
  const contas = await db.from('contas').select('nome, chave_pix, titular, ativa').eq('loja_id', id).not('chave_pix', 'is', null)
  for (const c of contas.data || []) {
    console.log(' conta:', c.nome, '| chave:', c.chave_pix, '| titular:', c.titular, '| ativa:', c.ativa)
  }
}
