// APAGA as duas fichas duplicadas e VAZIAS (nenhuma referência em lançamentos, vendas,
// créditos, chaves PIX, catálogo, pedidos, OS, encomendas, devoluções):
//   - "inova" (0dcb7839-1dc6-408d-86c6-b4f4fb7811eb) — cópia inativa; a ficha boa é a
//     "INOVA" (63fcac1f, fornecedor, ativa, com CNPJ e chave PIX);
//   - "WALLACE SAMPAIO PIMENTEL" (6974ea0bcc09e67eafe4af04idpessoa) — cópia inativa; a
//     boa é "Wallace Sampaio Pimentel" (6a450c0e, cliente, ativa, com CPF).
// Com elas fora, nenhum nome do cadastro fica repetido por cópia velha.
//
// DRY por padrão; grava com `--aplicar`. Backup com as linhas completas para restaurar.
// Uso: node scripts/arquivo/apagar-fichas-duplicadas-vazias.mjs [--aplicar]
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const APLICAR = process.argv.includes('--aplicar')
const IDS = ['0dcb7839-1dc6-408d-86c6-b4f4fb7811eb', '6974ea0bcc09e67eafe4af04idpessoa']

const antes = []
for (const id of IDS) {
  const { data: p, error } = await s.from('pessoas').select('*').eq('id', id).maybeSingle()
  if (error) throw new Error(error.message)
  if (!p) { console.log('já não existe:', id); continue }
  antes.push(p)
  console.log(JSON.stringify({ id: p.id, nome: p.nome, tipo: p.tipo, ativo: p.ativo, cpf_cnpj: p.cpf_cnpj, chave_pix: p.chave_pix }))
}
if (!antes.length) { console.log('nada a apagar'); process.exit(0) }
if (!APLICAR) { console.log('\nDRY RUN — rode com --aplicar para apagar estas', antes.length, 'fichas.'); process.exit(0) }

const agora = new Date().toISOString()
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-apagar-fichas-duplicadas-${agora.replace(/[:.]/g, '-')}.json`
fs.writeFileSync(arquivo, JSON.stringify({ feitoEm: agora, fichas_apagadas: antes,
  DESFAZER: 'reinserir em pessoas as linhas de "fichas_apagadas" (insert com todas as colunas)' }, null, 1))

for (const p of antes) {
  const { error } = await s.from('pessoas').delete().eq('id', p.id)
  if (error) throw new Error(`apagar ${p.nome} (${p.id}): ${error.message}`)
  console.log('apagada:', p.nome, p.id)
}

// confere
const { data: depois } = await s.from('pessoas').select('id, nome, nome_norm, tipo, ativo').in('nome_norm', ['inova', 'wallace sampaio pimentel', 'nova opcao']).order('nome_norm')
console.log('\nafter:')
for (const p of depois ?? []) console.log(` ${p.nome_norm} | ${p.nome} | ${p.tipo} | ${p.ativo ? 'ativo' : 'inativo'} | ${p.id}`)
console.log('backup + DESFAZER:', arquivo)
