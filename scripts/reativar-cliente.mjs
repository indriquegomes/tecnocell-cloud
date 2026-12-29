// WRITE: reativa cliente bloqueado/inativo — inverso de scripts/bloquear-cliente.mjs.
// Grava backup do estado anterior em docs/registros-banco/ e imprime o DESFAZER.
//
// Opcional --reabrir-fiado=<id do lançamento>: devolve ao A Receber a dívida que foi
// perdoada com o motivo "Não vou receber mais" (o painel não tem desfazer — ver
// docs/receitas/tutorial-desconto-fiado.md). Reverte a RPC aplicar_desconto_fiado:
// soma o desconto de volta no `valor`, tira a linha de desconto do histórico, volta a
// `pendente` e cancela a despesa "Perda com fiado" que o perdão criou.
//
// Uso: node scripts/reativar-cliente.mjs "NOME" [--reabrir-fiado=<id>] [--nota="texto"]
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const args = process.argv.slice(2)
const nome = (args.find((a) => !a.startsWith('--')) ?? '').trim()
const idFiado = args.find((a) => a.startsWith('--reabrir-fiado='))?.split('=')[1] ?? null
const nota = args.find((a) => a.startsWith('--nota='))?.slice('--nota='.length) ?? null
if (!nome) {
  console.error('uso: node scripts/reativar-cliente.mjs "NOME" [--reabrir-fiado=<id>] [--nota="texto"]')
  process.exit(1)
}

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })

const { data: achados, error } = await s.from('pessoas').select('*').ilike('nome', nome)
if (error) throw new Error(error.message)
const exatos = (achados ?? []).filter((p) => p.nome.trim().toUpperCase() === nome.toUpperCase())
const alvo = exatos[0] ?? (achados ?? [])[0]
if (!alvo) { console.error(`"${nome}" não encontrado — nada feito`); process.exit(1) }
if (exatos.length > 1) console.log(`aviso: ${exatos.length} fichas com o nome exato — usando ${alvo.id}`)

const quando = new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })
const backup = { quando: new Date().toISOString(), o_que: `reativacao de cliente (${alvo.nome}, ${alvo.id})`, antes: { pessoa: alvo }, linhas: [], desfazer: [] }

// 1) cadastro volta ao que era antes do bloqueio de 16/12
const observacoes = nota
  ? `${alvo.observacoes ? `${alvo.observacoes}\n` : ''}Reativado em ${quando}: ${nota}`
  : alvo.observacoes
backup.desfazer.push(
  `update pessoas set ativo=${alvo.ativo}, bloqueado_venda=${alvo.bloqueado_venda}, nao_vender=${alvo.nao_vender}, ` +
  `nao_vender_motivo=${alvo.nao_vender_motivo ? `'${alvo.nao_vender_motivo.replace(/'/g, "''")}'` : 'null'}, ` +
  `observacoes=${alvo.observacoes ? `'${alvo.observacoes.replace(/'/g, "''")}'` : 'null'} where id='${alvo.id}';`,
)
const { error: e1 } = await s.from('pessoas')
  .update({ ativo: true, bloqueado_venda: false, nao_vender: false, nao_vender_motivo: null, observacoes })
  .eq('id', alvo.id)
if (e1) throw new Error(`falha ao reativar ${alvo.nome}: ${e1.message}`)

// 2) dívida perdoada volta para o A Receber
if (idFiado) {
  const { data: fiado, error: e2 } = await s.from('lancamentos').select('*').eq('id', idFiado).maybeSingle()
  if (e2) throw new Error(e2.message)
  if (!fiado) throw new Error(`lançamento ${idFiado} não existe`)
  if (fiado.pessoa_id !== alvo.id) throw new Error(`lançamento ${idFiado} é de outra pessoa (${fiado.pessoa_nome})`)

  const hist = Array.isArray(fiado.historico_pagamentos) ? fiado.historico_pagamentos : []
  const descontos = hist.filter((h) => h?.tipo === 'desconto')
  const totalDesconto = descontos.reduce((a, h) => a + Number(h.valor ?? 0), 0)
  if (!descontos.length) throw new Error(`lançamento ${idFiado} não tem desconto no histórico — nada a reabrir`)

  const valorNovo = Math.round((Number(fiado.valor ?? 0) + totalDesconto) * 100) / 100
  const historicoNovo = hist.filter((h) => h?.tipo !== 'desconto')

  backup.linhas.push({ id: fiado.id, antes: { valor: fiado.valor, valor_pago: fiado.valor_pago, status: fiado.status, data_pagamento: fiado.data_pagamento, historico_pagamentos: fiado.historico_pagamentos } })
  backup.desfazer.push(
    `update lancamentos set valor=${fiado.valor}, status='${fiado.status}', data_pagamento=${fiado.data_pagamento ? `'${fiado.data_pagamento}'` : 'null'}, ` +
    `historico_pagamentos='${JSON.stringify(fiado.historico_pagamentos).replace(/'/g, "''")}'::jsonb where id='${fiado.id}';`,
  )

  const { error: e3 } = await s.from('lancamentos')
    .update({ valor: valorNovo, status: 'pendente', data_pagamento: null, historico_pagamentos: historicoNovo, updated_at: new Date().toISOString() })
    .eq('id', fiado.id)
  if (e3) throw new Error(`falha ao reabrir o fiado: ${e3.message}`)
  console.log(`fiado ${fiado.descricao}: valor ${fiado.valor} → ${valorNovo} · pago ${fiado.valor_pago} · em aberto ${(valorNovo - Number(fiado.valor_pago ?? 0)).toFixed(2)} · status pendente`)

  // 3) cancela a despesa que o perdão criou (categoria "Perda com fiado", mesmo valor)
  const { data: perdas, error: e4 } = await s.from('lancamentos')
    .select('*').eq('pessoa_id', alvo.id).eq('categoria', 'Perda com fiado').eq('status', 'pago').eq('valor', totalDesconto)
  if (e4) throw new Error(e4.message)
  for (const p of perdas ?? []) {
    backup.linhas.push({ id: p.id, antes: { status: p.status, valor_pago: p.valor_pago, data_pagamento: p.data_pagamento } })
    backup.desfazer.push(`update lancamentos set status='${p.status}', valor_pago=${p.valor_pago}, data_pagamento=${p.data_pagamento ? `'${p.data_pagamento}'` : 'null'} where id='${p.id}';`)
    const { error: e5 } = await s.from('lancamentos').update({ status: 'cancelado', updated_at: new Date().toISOString() }).eq('id', p.id)
    if (e5) throw new Error(`falha ao cancelar a perda: ${e5.message}`)
    console.log(`despesa cancelada: ${p.descricao} · R$ ${Number(p.valor).toFixed(2)}`)
  }
  if (!(perdas ?? []).length) console.log('aviso: não achei a despesa "Perda com fiado" desse valor — conferir o resultado do mês')
}

const arq = `docs/registros-banco/reativacao-cliente-${new Date().toISOString().replace(/[:.]/g, '-')}.json`
fs.writeFileSync(arq, JSON.stringify(backup, null, 2), 'utf8')

const { data: depois } = await s.from('pessoas').select('nome, ativo, bloqueado_venda, nao_vender, nao_vender_motivo, permite_fiado').eq('id', alvo.id).single()
console.log(`\n${depois?.nome} · ativo=${depois?.ativo} · bloqueado=${depois?.bloqueado_venda} · aviso=${depois?.nao_vender} · fiado=${depois?.permite_fiado}`)
console.log(`backup + DESFAZER: ${arq}`)
