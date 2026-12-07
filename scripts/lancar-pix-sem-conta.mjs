// LANÇA NO APP os PIX que saíram e não tinham conta nenhuma.
//
//   node --env-file=.env.local scripts/lancar-pix-sem-conta.mjs            (ensaio)
//   node --env-file=.env.local scripts/lancar-pix-sem-conta.mjs --aplicar   (grava)
//
// Cada caso foi conferido contra o extrato do robô (print no grupo) e contra o que o
// app tem hoje. Nenhum valor é inventado: a conta nasce PAGA, forma PIX, banco da loja,
// na data do PIX, e o comprovante é ligado nela.
//
// Casos (prints de 04/12 a 07/12/2026):
//   1) LUÍS FELIPE DA SILVA, R$ 76,00 — a devolução existe como VALE de R$ 76,00
//      (crédito f5180a9a, 04/12) e o cliente quis dinheiro. Cancela o crédito com
//      reembolso PIX: a conta nasce pelo caminho normal e o vale sai do saldo.
//   2) BRUNO LUÍS RIOS CATARINO PRAXEDES, R$ 100,00 — somam os dois vales dele
//      (R$ 1,00 de 02/12 + R$ 99,00 de 03/12). Os créditos são cancelados sem conta
//      ("só cancelar", porque o dinheiro já saiu) e UMA conta de R$ 100,00 registra o
//      PIX único.
//   3) ARNALDO MOTOBOY, R$ 199,00 — o crédito de R$ 199,00 já foi estornado em 05/12
//      sem devolução ligada, então nenhuma conta nasceu. O PIX saiu em 07/12 para a
//      conta de ARNALDO RIBEIRO TAVARES FILHO (dono da chave PIX, nome diferente do
//      cadastro): a conta de R$ 199,00 é lançada e a chave é registrada para o robô
//      achar sozinho da próxima vez.
//
// ELBER DE OLIVEIRA ARAUJO, R$ 60,00 — NÃO entra aqui: não há crédito, devolução nem
// venda com esse valor no nome dele. Sem origem provada, lançar seria chute.
import fs from 'node:fs'
import path from 'node:path'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !key) { console.error('faltou env'); process.exit(1) }
const aplicar = process.argv.includes('--aplicar')
const h = { apikey: key, Authorization: `Bearer ${key}`, 'content-type': 'application/json', prefer: 'return=representation' }
const get = async (p) => { const r = await fetch(`${url}/rest/v1/${p}`, { headers: h }); const j = await r.json(); return Array.isArray(j) ? j : [] }
const brl = (v) => 'R$ ' + Number(v ?? 0).toFixed(2).replace('.', ',')
const dia = (t) => String(t ?? '').slice(0, 10)

const BANCO = '24bff81f-9728-4e10-9b1b-9aad26a2952d'   // PagBank, a conta única
const LOJA_TERE = '81791d01-dc4a-485c-bbb8-f2b4cda6731c'

// Print de cada caso (pix_saidas). O id vem do valor + destinatário + dia.
async function acharPrint(valor, nome) {
  const lista = await get(`pix_saidas?select=id,recebido_em,valor,destinatario,status,lancamento_id&valor=eq.${valor}&status=eq.sem_par&order=recebido_em.desc&limit=5`)
  return lista.find((p) => String(p.destinatario ?? '').toUpperCase().includes(nome)) ?? lista[0] ?? null
}

async function ligarPrint(pixId, lancamentoId) {
  if (!pixId) return
  await fetch(`${url}/rest/v1/pix_saidas?id=eq.${pixId}`, {
    method: 'PATCH', headers: h,
    body: JSON.stringify({ lancamento_id: lancamentoId, status: 'casado', conciliado_em: new Date().toISOString(), conciliado_por: 'lançamento manual do PIX' }),
  })
}

async function estornar(creditoId, criarConta) {
  const r = await fetch(`${url}/rest/v1/rpc/estornar_credito_cliente`, {
    method: 'POST', headers: h, body: JSON.stringify({ p_credito_id: creditoId, p_criar_conta: criarConta }),
  })
  return await r.json()
}

const plano = []

// ---------- 1) LUÍS FELIPE DA SILVA — R$ 76,00 ----------
{
  const [credito] = await get('creditos_clientes?select=id,valor,pessoa_id,pessoa_nome,devolucao_id,estorna_credito_id&valor=eq.76&pessoa_nome=ilike.*LUIZ FELIPE*&created_at=gte.2026-12-01&limit=1')
  const print = await acharPrint(76, 'LUIS FELIPE')
  plano.push({
    caso: 'LUÍS FELIPE DA SILVA · R$ 76,00',
    acao: 'cancelar o vale de R$ 76,00 com reembolso PIX (a conta nasce pelo caminho normal)',
    credito,
    print,
  })
}

// ---------- 2) BRUNO LUÍS RIOS CATARINO PRAXEDES — R$ 100,00 ----------
{
  const creditos = await get('creditos_clientes?select=id,valor,pessoa_id,pessoa_nome,devolucao_id,estorna_credito_id,tipo&pessoa_id=eq.63d91da959a9c82974728a05&tipo=eq.credito&created_at=gte.2026-12-01&order=created_at')
  const print = await acharPrint(100, 'BRUNO LUIS')
  plano.push({ caso: 'BRUNO LUÍS RIOS CATARINO PRAXEDES · R$ 100,00', acao: `cancelar ${creditos.length} vale(s) (${creditos.map((c) => brl(c.valor)).join(' + ')}) e lançar UMA conta de R$ 100,00 paga em PIX`, creditos, print })
}

// ---------- 3) ARNALDO MOTOBOY — R$ 199,00 ----------
{
  const [pessoa] = await get('pessoas?select=id,nome&id=eq.6514946c315710559f6efeb6')
  const print = await acharPrint(199, 'ARNALDO')
  plano.push({ caso: 'ARNALDO MOTOBOY · R$ 199,00', acao: 'lançar conta paga em PIX (o crédito foi estornado sem devolução, nada nasceu) e registrar a chave do favorecido', pessoa, print })
}

console.log('PLANO — PIX que saíram e não tinham conta\n')
for (const p of plano) {
  console.log(p.caso)
  console.log('   ação:', p.acao)
  console.log('   print:', p.print ? `${dia(p.print.recebido_em)} · ${brl(p.print.valor)} · ${p.print.destinatario} (id ${String(p.print.id).slice(0, 8)})` : 'NÃO ENCONTRADO')
  if (p.credito) console.log('   crédito:', p.credito.id, brl(p.credito.valor), p.credito.pessoa_nome, p.credito.estorna_credito_id ? '(JÁ ESTORNADO)' : '')
  if (p.creditos) for (const c of p.creditos) console.log('   crédito:', c.id, brl(c.valor), c.estorna_credito_id ? '(JÁ ESTORNADO)' : '')
  if (p.pessoa) console.log('   pessoa:', p.pessoa.id, p.pessoa.nome)
  console.log('')
}

if (!aplicar) { console.log('(ensaio: nada gravado. --aplicar executa os 3 casos.)'); process.exit(0) }

const dir = path.join('docs', 'registros-banco', '2026-12')
fs.mkdirSync(dir, { recursive: true })
const arquivo = path.join(dir, `lancar-pix-sem-conta-${Date.now()}.json`)
const feito = []

// 1) LUÍS FELIPE
{
  const p = plano[0]
  const r = await estornar(p.credito.id, true)
  const lancId = r?.lancamento_id ?? null
  if (lancId) {
    await fetch(`${url}/rest/v1/lancamentos?id=eq.${lancId}`, {
      method: 'PATCH', headers: h,
      body: JSON.stringify({
        forma_pagamento: 'pix', conta_id: BANCO, status: 'pago',
        valor_pago: Number(p.credito.valor), data_pagamento: `${dia(p.print.recebido_em)}T12:00:00-03:00`,
        ...(p.credito.devolucao_id ? { devolucao_id: p.credito.devolucao_id } : {}),
        ...(p.credito.pessoa_id ? { pessoa_id: p.credito.pessoa_id } : {}),
        updated_at: new Date().toISOString(),
      }),
    })
    await ligarPrint(p.print?.id, lancId)
  }
  feito.push({ caso: p.caso, lancamento_id: lancId, estorno: r })
  console.log('LUÍS FELIPE → conta', lancId)
}

// 2) BRUNO
{
  const p = plano[1]
  for (const c of p.creditos) {
    const r = await estornar(c.id, false)
    feito.push({ caso: p.caso, credito_estornado: c.id, valor: c.valor, r })
  }
  const corpo = {
    descricao: 'Devolução — BRUNO LUÍS RIOS CATARINO PRAXEDES (dois vales: R$ 1,00 + R$ 99,00)',
    valor: 100, tipo: 'pagar', status: 'pago', valor_pago: 100,
    data_competencia: `${dia(p.print.recebido_em)}T12:00:00-03:00`,
    data_vencimento: `${dia(p.print.recebido_em)}T12:00:00-03:00`,
    data_pagamento: `${dia(p.print.recebido_em)}T12:00:00-03:00`,
    forma_pagamento: 'pix', conta_id: BANCO, loja_id: LOJA_TERE,
    pessoa_id: '63d91da959a9c82974728a05', pessoa_nome: 'BRUNO LUIS RIOS CATARINO PRAXEDES',
    categoria: 'Devolução ao cliente', updated_at: new Date().toISOString(),
  }
  const r = await fetch(`${url}/rest/v1/lancamentos`, { method: 'POST', headers: h, body: JSON.stringify(corpo) })
  const j = await r.json()
  const contaId = Array.isArray(j) ? j[0]?.id : null
  if (contaId) await ligarPrint(p.print?.id, contaId)
  feito.push({ caso: p.caso, lancamento_id: contaId })
  console.log('BRUNO → conta', contaId)
}

// 3) ARNALDO
{
  const p = plano[2]
  const corpo = {
    descricao: 'Devolução — ARNALDO MOTOBOY (PIX para Arnaldo Ribeiro Tavares Filho)',
    valor: 199, tipo: 'pagar', status: 'pago', valor_pago: 199,
    data_competencia: `${dia(p.print.recebido_em)}T12:00:00-03:00`,
    data_vencimento: `${dia(p.print.recebido_em)}T12:00:00-03:00`,
    data_pagamento: `${dia(p.print.recebido_em)}T12:00:00-03:00`,
    forma_pagamento: 'pix', conta_id: BANCO, loja_id: LOJA_TERE,
    pessoa_id: p.pessoa.id, pessoa_nome: 'ARNALDO MOTOBOY',
    categoria: 'Devolução ao cliente', updated_at: new Date().toISOString(),
  }
  const r = await fetch(`${url}/rest/v1/lancamentos`, { method: 'POST', headers: h, body: JSON.stringify(corpo) })
  const j = await r.json()
  const contaId = Array.isArray(j) ? j[0]?.id : null
  if (contaId) await ligarPrint(p.print?.id, contaId)
  // chave do favorecido: o PIX vai para o nome dele, o cadastro é a loja
  const chave = await fetch(`${url}/rest/v1/pessoa_chaves_pix`, {
    method: 'POST', headers: h,
    body: JSON.stringify({ pessoa_id: p.pessoa.id, chave: null, tipo: null, favorecido: 'ARNALDO RIBEIRO TAVARES FILHO', ativo: true }),
  })
  feito.push({ caso: p.caso, lancamento_id: contaId, chave: chave.ok })
  console.log('ARNALDO → conta', contaId, '| chave registrada:', chave.ok)
}

fs.writeFileSync(arquivo, JSON.stringify(feito, null, 2), 'utf8')
console.log('\nbackup:', arquivo)
