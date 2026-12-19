// DEIXA PADRÃO dois resíduos que o conferir-divida-fornecedor acusou (19/12):
//
// 1. "h20" (1ba40682-0965-40b4-8e3e-f9cbfca88521) — cadastro criado por engano em 05/12
//    com ZERO no lugar da letra O, separado do H2O (698ca68bab433fc39fef7b75). Tem 8
//    lançamentos: 4 "PAGAMENTO DE MERCADORIA" pagos (3.095,17 · 418,00 · 2.592,40 ·
//    1.389,62) e 4 créditos negativos do abatimento que não achou nota (o cadastro não
//    tem nota). Junta tudo no H2O (pessoa_id e pessoa_nome) e apaga o cadastro "h20".
//
// 2. Linha c8d6c617 (H2O, R$ 615,90, "PAGAMENTO DE MERCADORIA", pendente, criada em
//    17/12 20:45 por João Vítor Maximiano França, sem pessoa_id): é o mesmo R$ 615,90 do
//    PIX do dia que o fechamento de Teresópolis já abateu às 20:14:24 (NOTA 152). Fica
//    cancelada — pendente, ela virava dívida fantasma que só aparecia pelo nome.
//
// DRY por padrão; grava com `--aplicar`.
// Uso: node scripts/arquivo/padronizar-h2o-h20-e-fantasma-615.mjs [--aplicar]
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const APLICAR = process.argv.includes('--aplicar')
const brl = (n) => (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const H20 = '1ba40682-0965-40b4-8e3e-f9cbfca88521'
const H2O = '698ca68bab433fc39fef7b75'
const FANTASMA = 'c8d6c617-2ec5-4af0-8294-5af28290c7cb'

const { data: h20 } = await s.from('pessoas').select('*').eq('id', H20).maybeSingle()
const { data: h2o } = await s.from('pessoas').select('id, nome, cpf_cnpj, chave_pix').eq('id', H2O).maybeSingle()
const { data: linhasH20 } = await s.from('lancamentos').select('*').eq('pessoa_id', H20)
const { data: fantasma } = await s.from('lancamentos').select('*').eq('id', FANTASMA).maybeSingle()

console.log('H2O:', JSON.stringify(h2o))
console.log('h20:', h20 ? JSON.stringify({ id: h20.id, nome: h20.nome, tipo: h20.tipo, ativo: h20.ativo, criado: h20.created_at }) : 'não existe mais')
console.log('linhas do h20:', (linhasH20 ?? []).length)
for (const l of linhasH20 ?? []) console.log(`  ${l.tipo} | ${l.status} | R$ ${brl(l.valor)} | pessoa_nome ${l.pessoa_nome} | ${l.descricao}`)
console.log('\nlinha fantasma 615,90:', fantasma ? JSON.stringify({ status: fantasma.status, valor: fantasma.valor, pessoa_nome: fantasma.pessoa_nome, pessoa_id: fantasma.pessoa_id, descricao: fantasma.descricao }) : 'não existe')

if (!APLICAR) { console.log('\nDRY RUN — rode com --aplicar.'); process.exit(0) }

const agora = new Date().toISOString()
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-h2o-h20-fantasma-${agora.replace(/[:.]/g, '-')}.json`
const backup = { feitoEm: agora, h20_pessoa: h20 ?? null, h20_lancamentos: linhasH20 ?? [], fantasma: fantasma ?? null,
  DESFAZER: {
    h20: `update lancamentos set pessoa_id='${H20}', pessoa_nome='h20' where id in (lista de h20_lancamentos); reinserir a pessoa h20 (h20_pessoa)`,
    fantasma: `update lancamentos set status='pendente' where id='${FANTASMA}'`,
  } }
fs.writeFileSync(arquivo, JSON.stringify(backup, null, 1))

if (linhasH20?.length) {
  const ids = linhasH20.map((l) => l.id)
  const { error } = await s.from('lancamentos').update({ pessoa_id: H2O, pessoa_nome: 'H2O', updated_at: agora }).in('id', ids)
  if (error) throw new Error('ligar linhas do h20 no H2O: ' + error.message)
  console.log('\nlinhas migradas para o H2O:', ids.length)
}
if (h20) {
  const { error } = await s.from('pessoas').delete().eq('id', H20)
  if (error) throw new Error('apagar cadastro h20: ' + error.message)
  console.log('cadastro "h20" apagado')
}
if (fantasma && fantasma.status === 'pendente') {
  const novaDesc = `${String(fantasma.descricao ?? 'PAGAMENTO DE MERCADORIA').trim()} (cancelado — duplicado: o PIX do dia de 17/12 já abateu R$ 615,90 na NOTA 152 de H2O)`
  const { error } = await s.from('lancamentos').update({ status: 'cancelado', descricao: novaDesc, pessoa_id: H2O, updated_at: agora }).eq('id', FANTASMA)
  if (error) throw new Error('cancelar linha fantasma: ' + error.message)
  console.log('linha fantasma 615,90 cancelada e ligada ao H2O')
}

// confere
const { data: h20depois } = await s.from('pessoas').select('id').eq('id', H20).maybeSingle()
const { data: sobrouH20 } = await s.from('lancamentos').select('id').eq('pessoa_id', H20)
const { data: pendH2O } = await s.from('lancamentos').select('valor').eq('pessoa_id', H2O).eq('tipo', 'pagar').eq('status', 'pendente')
console.log('\nH2O pendente agora: R$', brl((pendH2O ?? []).reduce((t, l) => t + Number(l.valor ?? 0), 0)), 'em', (pendH2O ?? []).length, 'linhas')
console.log('cadastro h20 existe?', h20depois ? 'sim' : 'não', '| linhas ainda no h20:', (sobrouH20 ?? []).length)
console.log('backup + DESFAZER:', arquivo)
