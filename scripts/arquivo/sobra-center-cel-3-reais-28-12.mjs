// SOBRA DE R$ 3,00 DO CENTER CEL — O CLIENTE PAGOU R$ 160,00 NUM FIADO DE R$ 157,00.
//
// Dono: "tem 162 com ele" (o atendente está com R$ 162,00 em dinheiro do acerto). A conta fecha
// exatamente: 224,00 (AMAURI JUNIOR) + 160,00 (CENTER CEL) + 76,00 (LUCAS MAIA) = R$ 460,00,
// menos os R$ 298,00 pagos ao motoboy Rafael Thomaz De Souza = R$ 162,00.
// No app o fiado do CENTER CEL (#21340) é R$ 157,00 — já baixado — então os R$ 3,00 pagos a
// mais ficaram sem registro. Este script lança esses R$ 3,00 como recebimento em dinheiro no
// caixa aberto de hoje de Teresópolis (341f7521), para a gaveta esperada bater com o dinheiro
// que o atendente está segurando.
//
// DRY por padrão; grava com `--aplicar`.
// Uso: node scripts/arquivo/sobra-center-cel-3-reais-28-12.mjs [--aplicar]
import fs from 'node:fs'
import crypto from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const APLICAR = process.argv.includes('--aplicar')
const brl = (n) => (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const CAIXA_HOJE = '341f7521-732f-4cb9-a1ae-bc9af6d5fc4e'
const VALOR = 3

const { data: cx } = await s.from('caixas').select('id, status, loja_id').eq('id', CAIXA_HOJE).maybeSingle()
if (!cx) throw new Error('não achei o caixa de hoje — pare')
if (cx.status !== 'aberto') throw new Error(`o caixa ${CAIXA_HOJE} está ${cx.status}, não aberto — pare`)

const { data: fiado } = await s.from('lancamentos')
  .select('id, valor, valor_pago, status, forma_pagamento')
  .eq('descricao', 'A Receber — Fiado #21340').maybeSingle()
if (!fiado) throw new Error('não achei o fiado #21340 do CENTER CEL — pare')
if (fiado.status !== 'pago') throw new Error(`o fiado do CENTER CEL está ${fiado.status}, não pago — pare`)
if (Number(fiado.valor) !== 157) throw new Error(`o fiado do CENTER CEL é ${fiado.valor}, não 157,00 — pare`)

const { data: ja } = await s.from('movimentos_caixa').select('id')
  .eq('caixa_id', CAIXA_HOJE).ilike('motivo', 'Sobra do CENTER CEL%')
if ((ja ?? []).length > 0) throw new Error('já existe a sobra do CENTER CEL neste caixa — pare')

const { data: esperadoAntes } = await s.rpc('calcular_valor_esperado', { p_caixa_id: CAIXA_HOJE })
console.log(`fiado #21340 CENTER CEL: R$ ${brl(fiado.valor)} ${fiado.status} (o cliente pagou R$ 160,00)`)
console.log(`esperado do caixa de hoje antes: R$ ${brl(esperadoAntes)}`)
console.log(`vai entrar: recebimento em dinheiro de R$ ${brl(VALOR)} — sobra do CENTER CEL`)
console.log(`esperado depois: R$ ${brl(Number(esperadoAntes) + VALOR)}`)
if (!APLICAR) { console.log('\nDRY RUN — nada foi gravado. Rode com --aplicar para valer.'); process.exit(0) }

const agora = new Date().toISOString()
fs.mkdirSync('docs/registros-banco/2026-12', { recursive: true })
const arquivo = `docs/registros-banco/2026-12/backup-sobra-center-cel-3-${agora.replace(/[:.]/g, '-')}.json`
const idMov = crypto.randomUUID()
fs.writeFileSync(arquivo, JSON.stringify({
  feitoEm: agora,
  pedido: 'O CENTER CEL pagou R$ 160,00 num fiado de R$ 157,00 (cobrança na rua em 26/12); lançar a sobra de R$ 3,00 no caixa de hoje de Teresópolis',
  antes: { fiado, esperadoAntes },
  criados: { movimento: idMov },
  DESFAZER: `delete from movimentos_caixa where id = '${idMov}';`,
}, null, 1))
console.log('backup:', arquivo)

const { error } = await s.from('movimentos_caixa').insert({
  id: idMov,
  caixa_id: CAIXA_HOJE,
  tipo: 'recebimento',
  motivo: 'Sobra do CENTER CEL — pagou R$ 160,00 num fiado de R$ 157,00 (cobrança recebida na rua em 26/12)',
  forma_pagamento: 'Dinheiro',
  valor: VALOR,
  lancamento_id: null,
  origem: 'correcao',
})
if (error) throw new Error('erro ao lançar a sobra: ' + error.message)

const { data: esperadoDepois } = await s.rpc('calcular_valor_esperado', { p_caixa_id: CAIXA_HOJE })
console.log(`esperado do caixa de hoje depois: R$ ${brl(esperadoDepois)}`)
