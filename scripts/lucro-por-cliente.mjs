// READ-ONLY: histórico de lucro de UM cliente (nada é gravado).
//
// Uso:  node scripts/lucro-por-cliente.mjs "IMPERA"
//
// Régua de lucro = a mesma do DRE / relatório Condensado:
//   faturamento = vendas.total da venda concluída
//   custo       = itens_venda.quantidade × coalesce(custo_unitario, produtos.preco_custo, 0)
//                 (custo TRAVADO na venda; ajustar o cadastro hoje não reescreve o passado)
//   lucro       = faturamento − custo
//
// Entra a venda do app (origem 'app') E a venda importada do SIGE (origem 'sige',
// que fica com uso_interno = true só para sair dos relatórios — migration
// 2026-11-10-venda-origem). As duas são venda real do cliente.
// Devolução sai do faturamento e do lucro do mês em que ela aconteceu.
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const TODOS = process.argv.includes('--todos')
const CORTE = process.argv.includes('--corte')
const GRUPO = process.argv.find((a) => a.startsWith('--grupo='))?.slice('--grupo='.length) ?? null
const BUSCA = (process.argv[2] ?? '').trim()
if (!BUSCA && !TODOS && !GRUPO && !CORTE) { console.error('uso: node scripts/lucro-por-cliente.mjs "NOME"   |   --todos   |   --corte   |   --grupo=TRICELL'); process.exit(1) }

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })

const PAGINA = 1000
async function tudo(fazer) {
  const out = []
  for (let from = 0; ; from += PAGINA) {
    const { data, error } = await fazer(from, from + PAGINA - 1)
    if (error) throw new Error(error.message)
    if (!data?.length) break
    out.push(...data)
    if (data.length < PAGINA) break
  }
  return out
}
const brl = (n) => Number(n ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const ps = (n) => `${Number(n ?? 0).toFixed(1)}%`
const campos = (n, w) => brl(n).padStart(w)
const dia = (iso) => {
  const t = String(iso)
  // data pura (T00:00:00+00:00) é DIA; instante converte pro fuso de São Paulo
  if (t.endsWith('T00:00:00+00:00')) return `${t.slice(8, 10)}/${t.slice(5, 7)}/${t.slice(0, 4)}`
  return new Date(t).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })
}
const mesSP = (iso) => {
  const t = String(iso)
  if (t.endsWith('T00:00:00+00:00')) return t.slice(0, 7)
  return new Date(t).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit' }).split('/').reverse().join('-')
}

// ---------------------------------------------------------------------------
// --todos: ranking de lucro REAL por cliente (histórico inteiro, nada gravado).
// Lê as tabelas grandes uma vez (vendas/itens/devoluções) e soma em memória.
// ---------------------------------------------------------------------------
if (TODOS || GRUPO || CORTE) {
  const t0 = Date.now()
  // --grupo=TRICELL: soma cadastros diferentes que são a MESMA loja.
  const grupoIds = GRUPO
    ? new Set((await tudo((a, b) => s.from('pessoas').select('id, nome').ilike('nome', `%${GRUPO}%`).order('id').range(a, b))).map((p) => p.id))
    : null
  if (grupoIds && grupoIds.size === 0) { console.log(`nenhum cadastro com "${GRUPO}"`); process.exit(0) }
  const vendas = grupoIds
    ? await tudo((a, b) => s.from('vendas')
      .select('id, numero, created_at, total, pessoa_id, status').eq('status', 'concluida')
      .in('pessoa_id', [...grupoIds]).order('id').range(a, b))
    : await tudo((a, b) => s.from('vendas')
      .select('id, numero, created_at, total, pessoa_id, status, deposito_id').eq('status', 'concluida').order('id').range(a, b))
  const comPessoa = vendas.filter((v) => v.pessoa_id)
  const vendaDe = new Map(comPessoa.map((v) => [v.id, v]))
  const itens = await tudo((a, b) => s.from('itens_venda')
    .select('id, venda_id, produto_id, quantidade, custo_unitario').order('id').range(a, b))
  const prods = await tudo((a, b) => s.from('produtos').select('id, preco_custo').order('id').range(a, b))
  const custoAtual = new Map(prods.map((p) => [p.id, Number(p.preco_custo ?? 0)]))

  const acc = new Map()
  const zero = () => ({ n: 0, fat: 0, custo: 0, dev: 0, devCusto: 0, nDev: 0, troca: 0 })
  const pega = (pid) => { const r = acc.get(pid) ?? zero(); acc.set(pid, r); return r }
  const custoDe = new Map()
  const custoVenda = new Map()
  for (const it of itens) {
    const v = vendaDe.get(it.venda_id)
    if (!v) continue
    const c = Number(it.custo_unitario ?? custoAtual.get(it.produto_id) ?? 0)
    custoDe.set(`${it.venda_id}|${it.produto_id}`, c)
    const lin = c * Number(it.quantidade ?? 0)
    custoVenda.set(it.venda_id, (custoVenda.get(it.venda_id) ?? 0) + lin)
    const r = pega(v.pessoa_id)
    r.custo += lin
  }
  for (const v of comPessoa) pega(v.pessoa_id).n++, (pega(v.pessoa_id).fat += Number(v.total ?? 0))

  const devs = await tudo((a, b) => s.from('devolucoes')
    .select('id, venda_id, valor_total, status, created_at').neq('status', 'cancelada').order('id').range(a, b))
  const devDe = new Map(devs.filter((d) => vendaDe.has(d.venda_id)).map((d) => [d.id, d]))
  for (const d of devDe.values()) {
    const r = pega(vendaDe.get(d.venda_id).pessoa_id)
    r.dev += Number(d.valor_total ?? 0); r.nDev++
  }
  const devItens = await tudo((a, b) => s.from('itens_devolucao')
    .select('id, devolucao_id, produto_id, quantidade, status_produto').in('status_produto', ['ok']).order('id').range(a, b))
  const devCustoMes = new Map()
  for (const it of devItens) {
    const d = devDe.get(it.devolucao_id)
    if (!d) continue
    const c = Number(it.quantidade ?? 0) * (custoDe.get(`${d.venda_id}|${it.produto_id}`) ?? 0)
    pega(vendaDe.get(d.venda_id).pessoa_id).devCusto += c
    const k = mesSP(d.created_at)
    devCustoMes.set(k, (devCustoMes.get(k) ?? 0) + c)
  }
  // Peça que NÃO voltou ao estoque (status 'troca' = foi para o fornecedor; 'avaria' =
  // quebrada). Custo do que saiu daqui. Só vira perda de verdade quando o fornecedor
  // não repõe (aí nasce a conta "Perda de troca", fora desta conta).
  const devItensTroca = await tudo((a, b) => s.from('itens_devolucao')
    .select('id, devolucao_id, produto_id, quantidade, status_produto').neq('status_produto', 'ok').order('id').range(a, b))
  for (const it of devItensTroca) {
    const d = devDe.get(it.devolucao_id)
    if (!d) continue
    pega(vendaDe.get(d.venda_id).pessoa_id).troca += Number(it.quantidade ?? 0) * (custoDe.get(`${d.venda_id}|${it.produto_id}`) ?? 0)
  }

  const nomes = new Map((await tudo((a, b) => s.from('pessoas').select('id, nome').order('id').range(a, b))).map((p) => [p.id, p.nome]))
  const linhas = [...acc].map(([id, r]) => ({
    nome: nomes.get(id) ?? '(sem cadastro)', ...r, lucro: r.fat - r.custo - r.dev + r.devCusto,
  })).filter((l) => l.n > 0)

  // -------------------------------------------------------------------------
  // --corte: quem vale cortar (READ-ONLY). Junta o lucro real do histórico
  // (mesma régua do resto do script) com fiado em aberto/atrasado, vale-crédito
  // parado e há quanto tempo o cliente não compra. Nada é gravado.
  // -------------------------------------------------------------------------
  if (process.argv.includes('--corte')) {
    const hojeSP = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
    const emDia = (iso) => {
      const t = String(iso)
      return t.endsWith('T00:00:00+00:00') ? t.slice(0, 10) : new Date(t).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
    }
    const diasEntre = (de, ate) => Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86400000)
    const ultima = new Map()
    for (const v of comPessoa) {
      const d = emDia(v.created_at)
      if (!ultima.has(v.pessoa_id) || d > ultima.get(v.pessoa_id)) ultima.set(v.pessoa_id, d)
    }
    const pend = await tudo((a, b) => s.from('lancamentos')
      .select('id, pessoa_id, venda_id, valor, valor_pago, data_vencimento')
      .eq('tipo', 'receber').eq('status', 'pendente').order('id').range(a, b))
    // nota antiga sem pessoa_id se liga ao cliente pela venda (regra da tela Fiados)
    const semDono = pend.filter((l) => !l.pessoa_id && l.venda_id)
    const donoPorVenda = new Map()
    const idsVenda = [...new Set(semDono.map((l) => l.venda_id))]
    for (let i = 0; i < idsVenda.length; i += 200) {
      const { data } = await s.from('vendas').select('id, pessoa_id').in('id', idsVenda.slice(i, i + 200))
      for (const v of data ?? []) donoPorVenda.set(v.id, v.pessoa_id)
    }
    const fiado = new Map()
    for (const l of pend) {
      const dono = l.pessoa_id ?? donoPorVenda.get(l.venda_id)
      if (!dono) continue
      const r = fiado.get(dono) ?? { aberto: 0, vencido: 0, dias: 0, n: 0 }
      const resta = Number(l.valor ?? 0) - Number(l.valor_pago ?? 0)
      r.aberto += resta; r.n++
      if (l.data_vencimento) {
        const d = diasEntre(emDia(l.data_vencimento), hojeSP)
        if (d > 0) { r.vencido += resta; r.dias = Math.max(r.dias, d) }
      }
      fiado.set(dono, r)
    }
    const cred = await tudo((a, b) => s.from('creditos_clientes').select('pessoa_id, tipo, valor').order('id').range(a, b))
    const vale = new Map()
    for (const c of cred) {
      if (!c.pessoa_id) continue
      const sinal = c.tipo === 'uso' || c.tipo === 'estorno' ? -1 : 1
      vale.set(c.pessoa_id, (vale.get(c.pessoa_id) ?? 0) + sinal * Number(c.valor ?? 0))
    }
    // quanto cada cliente comprou em cada loja (o depósito da venda diz a loja)
    const depositos = await tudo((a, b) => s.from('depositos').select('id, nome, loja_id').order('id').range(a, b))
    const lojas = await tudo((a, b) => s.from('lojas').select('id, nome').order('id').range(a, b))
    const nomeLoja = new Map(depositos.map((d) => [d.id, lojas.find((l) => l.id === d.loja_id)?.nome ?? d.nome]))
    const fatLoja = new Map()
    for (const v of comPessoa) {
      const k = nomeLoja.get(v.deposito_id) ?? '(sem loja)'
      const m = fatLoja.get(v.pessoa_id) ?? new Map()
      m.set(k, (m.get(k) ?? 0) + Number(v.total ?? 0))
      fatLoja.set(v.pessoa_id, m)
    }
    const lojasDo = (id) => [...(fatLoja.get(id) ?? new Map())].sort((a, b) => b[1] - a[1])

    // quem já está marcado "não vender" no cadastro — não repetir como sugestão nova
    const bloqueados = new Set((await tudo((a, b) => s.from('pessoas').select('id, nao_vender').eq('nao_vender', true).order('id').range(a, b))).map((p) => p.id))

    const detalhe = [...acc].map(([id, r]) => {
      const f = fiado.get(id) ?? { aberto: 0, vencido: 0, dias: 0, n: 0 }
      const uc = ultima.get(id) ?? hojeSP
      const lucro = r.fat - r.custo - r.dev + r.devCusto
      // "pior primeiro" = dinheiro que ele tira da loja: prejuízo real + dívida atrasada 30+ dias
      const score = Math.max(0, -lucro) + (f.dias >= 30 ? f.vencido : 0)
      return {
        id, nome: nomes.get(id) ?? '(sem cadastro)', ...r,
        lucro,
        margem: r.fat > 0 ? (lucro / r.fat) * 100 : 0,
        pctDev: r.fat > 0 ? (r.dev / r.fat) * 100 : 0,
        fiadoAberto: f.aberto, fiadoVencido: f.vencido, fiadoDias: f.dias, fiadoN: f.n,
        vale: vale.get(id) ?? 0,
        semCompra: diasEntre(uc, hojeSP), ultimaCompra: uc,
        jaBloqueado: bloqueados.has(id),
        lojas: lojasDo(id), score,
      }
    }).filter((l) => l.n > 0)

    const marca = (l) => (l.jaBloqueado ? ' 🔒' : '')
    const linhaC = (i, l) => `${String(i).padStart(3)} ${(l.nome + marca(l)).slice(0, 32).padEnd(32)} ${String(l.n).padStart(4)}v  fat ${campos(l.fat, 12)}  lucro ${campos(l.lucro, 11)}  ${ps(l.margem).padStart(6)}  dev ${ps(l.pctDev).padStart(6)}  troca ${campos(l.troca, 9)}  ${String(l.semCompra).padStart(4)}d`
    const lista = (titulo, arr, nota) => {
      console.log('')
      console.log(`${titulo}: ${arr.length}${nota ? ' · ' + nota : ''}`)
      if (!arr.length) return
      console.log('  #  cliente                          vendas    faturamento        lucro   margem    devol.     troca ult.compra')
      arr.forEach((l, i) => console.log(linhaC(i + 1, l)))
    }

    const negativos = detalhe.filter((l) => l.lucro < 0).sort((a, b) => a.lucro - b.lucro)
    const margemBaixa = detalhe.filter((l) => l.fat >= 5000 && l.margem < 12).sort((a, b) => a.margem - b.margem)
    // custo do que ele mandou de volta e a peça não voltou ao estoque (troca/avaria)
    const trocaAlta = detalhe
      .filter((l) => l.fat >= 2000 && l.troca / l.fat >= 0.02)
      .sort((a, b) => b.troca / b.fat - a.troca / a.fat)
    const fiadoVencido = detalhe.filter((l) => l.fiadoVencido > 0).sort((a, b) => b.fiadoVencido - a.fiadoVencido)
    const creditoParado = detalhe.filter((l) => l.vale > 0 && l.semCompra >= 90).sort((a, b) => b.vale - a.vale)

    const soma = (arr, f) => arr.reduce((t, l) => t + l[f], 0)
    const fatCasa = soma(detalhe, 'fat')
    const faixa = (de, ate) => fiadoVencido.filter((l) => l.fiadoDias >= de && l.fiadoDias < ate)
    const tarde = fiadoVencido.filter((l) => l.fiadoDias >= 30).sort((a, b) => b.fiadoDias - a.fiadoDias)

    console.log(`CORTE DE CLIENTES · ${detalhe.length} clientes com compra · margem média da casa ${ps(fatCasa ? (soma(detalhe, 'lucro') / fatCasa) * 100 : 0)}`)
    console.log(`prejuízo líquido (lucro real < 0): ${brl(soma(negativos, 'lucro'))} em ${negativos.length} cliente(s) · já marcados não vender: ${negativos.filter((l) => l.jaBloqueado).length}`)
    console.log(`fiado vencido: ${brl(soma(fiadoVencido, 'fiadoVencido'))} em ${fiadoVencido.length} cliente(s)`)
    console.log(`  até 15 dias: ${brl(soma(faixa(1, 16), 'fiadoVencido'))} (${faixa(1, 16).length}) · 16–30: ${brl(soma(faixa(16, 31), 'fiadoVencido'))} (${faixa(16, 31).length}) · 31–60: ${brl(soma(faixa(31, 61), 'fiadoVencido'))} (${faixa(31, 61).length}) · 60+: ${brl(soma(fiadoVencido.filter((l) => l.fiadoDias >= 60), 'fiadoVencido'))} (${fiadoVencido.filter((l) => l.fiadoDias >= 60).length})`)
    console.log(`custo do que saiu em troca (peça mandada ao fornecedor, a preço de custo): ${brl(soma(detalhe, 'troca'))}`)
    console.log(`vale-crédito parado (90+ dias sem comprar): ${brl(soma(creditoParado, 'vale'))} em ${creditoParado.length} cliente(s)`)
    console.log('(🔒 = já está marcado "não vender" no cadastro)')

    lista('PREJUÍZO CERTO — vendeu abaixo do custo, devolveu, ou os dois (cortar ou só à vista)', negativos.slice(0, 25), `total ${brl(soma(negativos, 'lucro'))}`)
    console.log('')
    console.log(`FIADO ATRASADO 30 DIAS OU MAIS — candidato a parar o fiado: ${tarde.length} cliente(s) · ${brl(soma(tarde, 'fiadoVencido'))}`)
    if (!tarde.length) console.log('  nenhum')
    console.log('  #  cliente                          atraso     aberto    vencido       lucro do cliente')
    tarde.slice(0, 30).forEach((l, i) => console.log(`${String(i + 1).padStart(3)} ${(l.nome + marca(l)).slice(0, 32).padEnd(32)} ${String(l.fiadoDias).padStart(4)}d  ${campos(l.fiadoAberto, 11)}  ${campos(l.fiadoVencido, 11)}  ${campos(l.lucro, 11)}`))
    lista('VENDE MUITO E RENDE POUCO — margem abaixo de 12% com R$ 5 mil+ de faturamento (renegociar preço, não cortar)', margemBaixa.slice(0, 20))
    console.log('')
    console.log(`USA A LOJA COMO ESTOQUE — 2%+ do que compra sai em troca (custo da peça mandada ao fornecedor): ${trocaAlta.length} cliente(s)`)
    console.log('  #  cliente                          comprou      troca   % da compra        lucro   devol.')
    trocaAlta.slice(0, 25).forEach((l, i) => console.log(`${String(i + 1).padStart(3)} ${(l.nome + marca(l)).slice(0, 32).padEnd(32)} ${campos(l.fat, 11)} ${campos(l.troca, 10)}  ${ps((l.troca / l.fat) * 100).padStart(8)}   ${campos(l.lucro, 11)}  ${ps(l.pctDev).padStart(6)}`))
    lista('CRÉDITO PARADO — saldo de vale-crédito sem compra há 90+ dias (passivo que ele ainda pode usar)', creditoParado.slice(0, 20), `total ${brl(soma(creditoParado, 'vale'))}`)

    // ---- CRUZADO: dívida × compras concluídas × lucro × devolução ----
    if (process.argv.includes('--cruzado')) {
      const deve = (l) => l.fiadoAberto > 0
      const impacto = (l) => l.fiadoAberto + Math.max(0, -l.lucro)
      const quad = [
        ['DEVE E DÁ PREJUÍZO — cortar', (l) => deve(l) && l.lucro < 0],
        ['DEVE E DÁ LUCRO — só cobrar, não cortar', (l) => deve(l) && l.lucro >= 0],
        ['NÃO DEVE E DÁ PREJUÍZO — cortar ou só à vista', (l) => !deve(l) && l.lucro < 0],
        ['NÃO DEVE, DÁ LUCRO, MAS DEVOLVE 20%+ — renegociar troca', (l) => !deve(l) && l.lucro >= 0 && l.pctDev >= 20],
      ]
      console.log('')
      console.log('CRUZAMENTO — dívida × lucro (devolução vai na coluna "devolvido")')
      console.log('  quadrante                                       clientes    dívida       lucro   devolvido')
      for (const [titulo, f] of quad) {
        const arr = detalhe.filter(f)
        if (!arr.length) continue
        console.log(`  ${titulo.padEnd(46)} ${String(arr.length).padStart(5)}  ${campos(soma(arr, 'fiadoAberto'), 10)}  ${campos(soma(arr, 'lucro'), 11)}  ${campos(soma(arr, 'dev'), 11)}`)
      }

      const cruz = detalhe.filter((l) => deve(l) || l.lucro < 0 || l.pctDev >= 20).sort((a, b) => impacto(b) - impacto(a))
      console.log('')
      console.log(`TABELA CRUZADA — ${cruz.length} cliente(s), maior impacto primeiro`)
      console.log('  #  cliente                          compras    comprou        lucro    devolvido   %dev     dívida  atraso')
      for (const [i, l] of cruz.entries()) {
        console.log(`${String(i + 1).padStart(3)} ${(l.nome + marca(l)).slice(0, 32).padEnd(32)} ${String(l.n).padStart(5)}  ${campos(l.fat, 10)}  ${campos(l.lucro, 11)}  ${campos(l.dev, 11)}  ${ps(l.pctDev).padStart(5)}  ${campos(l.fiadoAberto, 10)}  ${l.fiadoDias > 0 ? `${l.fiadoDias}d`.padStart(6) : '     —'}`)
      }
      const comDev = cruz.filter((l) => l.pctDev >= 20)
      console.log('')
      console.log(`resumo: ${cruz.filter((l) => l.lucro < 0).length} com prejuízo (${brl(soma(cruz.filter((l) => l.lucro < 0), 'lucro'))}) · ${cruz.filter(deve).length} devendo (${brl(soma(cruz.filter(deve), 'fiadoAberto'))}) · ${comDev.length} devolvem 20%+ (${brl(soma(comDev, 'dev'))} devolvidos, ${brl(soma(comDev, 'lucro'))} de lucro)`)

      // planilha com a tabela cruzada inteira (BOM para o Excel abrir acento certo)
      const csvAlvo = process.argv.find((a) => a.startsWith('--csv='))?.slice('--csv='.length)
      if (csvAlvo) {
        const num = (n) => String(Number(n ?? 0).toFixed(2)).replace('.', ',')
        const cabec = ['Cliente', 'Loja', 'Compras', 'Comprou', 'Lucro real', 'Devolvido', '% devolvido', 'Dívida aberta', 'Atraso (dias)', 'Dívida vencida', 'Compra nas duas lojas']
        const campo = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
        const corpo = cruz.map((l) => [
          campo(l.nome), campo(l.lojas[0]?.[0] ?? ''), l.n, num(l.fat), num(l.lucro), num(l.dev), num(l.pctDev),
          num(l.fiadoAberto), l.fiadoDias, num(l.fiadoVencido), l.lojas.length > 1 ? 'sim' : '',
        ].join(';'))
        fs.writeFileSync(csvAlvo, '\uFEFF' + [cabec.join(';'), ...corpo].join('\r\n'), 'utf8')
        console.log(`CSV: ${csvAlvo} (${cruz.length} linha(s))`)
      }
    }

    // ---- o mesmo que o PDF mostra: pior primeiro, com a loja de cada um ----
    const motivo = (l) => {
      const m = []
      if (l.lucro < 0) m.push('prejuízo')
      if (l.pctDev >= 20) m.push(`devolveu ${Number(l.pctDev).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`)
      if (l.fiadoDias >= 30) m.push(`deve há ${l.fiadoDias} dias (${brl(l.fiadoVencido)})`)
      return m.join(' · ')
    }
    const piores = detalhe.filter((l) => l.score > 0).sort((a, b) => b.score - a.score)
    console.log('')
    console.log(`PIOR PRIMEIRO — prejuízo + dívida atrasada 30+: ${piores.length} cliente(s)`)
    console.log('  #  cliente                          loja principal           comprou        lucro    devol.   atraso')
    piores.forEach((l, i) => console.log(`${String(i + 1).padStart(3)} ${(l.nome + marca(l)).slice(0, 32).padEnd(32)} ${String(l.lojas[0]?.[0] ?? '—').slice(0, 22).padEnd(22)} ${campos(l.fat, 11)} ${campos(l.lucro, 12)} ${ps(l.pctDev).padStart(8)} ${l.fiadoDias >= 30 ? `${l.fiadoDias}d` : '—'}`))
    const jsonAlvo = process.argv.find((a) => a.startsWith('--json='))?.slice('--json='.length)
    if (jsonAlvo) {
      const saida = piores.map((l) => ({
        nome: l.nome, lojas: l.lojas, compras: l.n, comprou: l.fat, lucro: l.lucro,
        devolvido: l.dev, devolvidoPct: l.pctDev, dividaAberta: l.fiadoAberto,
        atrasoDias: l.fiadoDias >= 30 ? l.fiadoDias : 0,
        dividaAtrasada: l.fiadoDias >= 30 ? l.fiadoVencido : 0, motivo: motivo(l), pior: l.score,
      }))
      fs.writeFileSync(jsonAlvo, JSON.stringify(saida, null, 2), 'utf8')
      console.log(`\nJSON: ${jsonAlvo} (${saida.length} cliente(s))`)
    }
    console.log('')
    console.log(`(leitura: ${((Date.now() - t0) / 1000).toFixed(1)}s)`)
    process.exit(0)
  }

  const tot = linhas.reduce((t, l) => ({
    n: t.n + l.n, fat: t.fat + l.fat, custo: t.custo + l.custo, dev: t.dev + l.dev, devCusto: t.devCusto + l.devCusto, lucro: t.lucro + l.lucro,
  }), { n: 0, fat: 0, custo: 0, dev: 0, devCusto: 0, lucro: 0 })
  const pctMargem = (l) => (l.fat > 0 ? (l.lucro / l.fat) * 100 : 0)
  const pctDev = (l) => (l.fat > 0 ? (l.dev / l.fat) * 100 : 0)
  const top = [...linhas].sort((a, b) => b.lucro - a.lucro)
  const linha = (i, l) => `${String(i).padStart(3)} ${l.nome.slice(0, 34).padEnd(34)} ${String(l.n).padStart(4)}  fat ${campos(l.fat, 12)}  lucro ${campos(l.lucro, 11)}  ${ps(pctMargem(l)).padStart(6)}  dev ${ps(pctDev(l)).padStart(6)}`

  // ---- modo GRUPO: cadastros diferentes que são a MESMA loja, somados ----
  if (grupoIds) {
    const inIds = [...grupoIds]
    console.log(`GRUPO "${GRUPO}" · ${linhas.length} cadastro(s) somados como UMA loja · ${tot.n} vendas`)
    console.log(`faturamento ${brl(tot.fat)} − custo ${brl(tot.custo)} − devoluções ${brl(tot.dev)} + peça de volta ${brl(tot.devCusto)} = LUCRO ${brl(tot.lucro)} · margem ${ps(pctMargem(tot))}`)
    const dt = comPessoa.map((v) => String(v.created_at)).sort()
    console.log(`período: ${dia(dt[0])} → ${dia(dt.at(-1))} · ticket médio ${brl(tot.n ? tot.fat / tot.n : 0)}`)
    console.log('')
    console.log('CADASTROS (cada um e o que soma):')
    top.forEach((l, i) => console.log(linha(i + 1, l)))
    console.log('')
    const porMes = new Map()
    for (const v of comPessoa) {
      const k = mesSP(v.created_at)
      const r = porMes.get(k) ?? { n: 0, fat: 0, custo: 0, dev: 0 }
      r.n++; r.fat += Number(v.total ?? 0); r.custo += custoVenda.get(v.id) ?? 0
      porMes.set(k, r)
    }
    for (const d of devDe.values()) {
      const k = mesSP(d.created_at)
      const r = porMes.get(k) ?? { n: 0, fat: 0, custo: 0, dev: 0 }
      r.dev += Number(d.valor_total ?? 0)
      porMes.set(k, r)
    }
    console.log('POR MÊS:')
    for (const [k, r] of [...porMes].sort()) {
      const lucro = r.fat - r.custo - r.dev + (devCustoMes.get(k) ?? 0)
      console.log(`  ${k} · ${String(r.n).padStart(4)} venda(s) · fat ${campos(r.fat, 12)} · custo ${campos(r.custo, 11)} · lucro ${campos(lucro, 11)} · ${ps(r.fat ? (lucro / r.fat) * 100 : 0).padStart(6)}${r.dev ? `  (devolvido ${brl(r.dev)})` : ''}`)
    }
    console.log('')
    const { data: pend } = await s.from('lancamentos').select('valor, valor_pago, data_vencimento').in('pessoa_id', inIds).eq('status', 'pendente')
    const { data: cred } = await s.from('creditos_clientes').select('tipo, valor').in('pessoa_id', inIds)
    const saldoCred = (cred ?? []).reduce((a, c) => a + (c.tipo === 'uso' || c.tipo === 'estorno' ? -Number(c.valor) : Number(c.valor)), 0)
    console.log(`EM ABERTO: fiado ${pend?.length ?? 0} linha(s) · ${brl((pend ?? []).reduce((a, l) => a + Number(l.valor ?? 0) - Number(l.valor_pago ?? 0), 0))} · vale-crédito ${brl(saldoCred)}`)
    console.log(`devoluções: ${devDe.size} · ${brl(tot.dev)} (${ps(pctDev(tot))} do faturamento)`)
    console.log('')
    console.log('20 MAIORES LUCROS EM UMA VENDA:')
    const porVenda = comPessoa.map((v) => ({
      ...v, lucro: Number(v.total ?? 0) - (custoVenda.get(v.id) ?? 0),
    })).sort((a, b) => b.lucro - a.lucro).slice(0, 20)
    for (const v of porVenda) console.log(`  ${dia(v.created_at)} · venda ${v.numero} · fat ${brl(v.total)} · lucro ${brl(v.lucro)}`)
    console.log('')
    process.exit(0)
  }

  console.log(`HISTÓRICO INTEIRO · ${linhas.length} clientes com venda · ${tot.n} vendas concluídas`)
  console.log(`faturamento ${brl(tot.fat)} − custo ${brl(tot.custo)} − devoluções ${brl(tot.dev)} + peça de volta ${brl(tot.devCusto)} = LUCRO ${brl(tot.lucro)} · margem ${ps(pctMargem(tot))}`)
  console.log('')
  console.log('TOP 20 POR LUCRO:')
  console.log('  #  cliente                              vendas    faturamento        lucro   margem    devol.')
  top.slice(0, 20).forEach((l, i) => console.log(linha(i + 1, l)))
  console.log('')
  const negativos = top.filter((l) => l.lucro < 0)
  console.log(`LUCRO NEGATIVO: ${negativos.length} cliente(s)${negativos.length ? ' · ' + brl(negativos.reduce((a, l) => a + l.lucro, 0)) : ''}`)
  negativos.slice(0, 10).forEach((l, i) => console.log(linha(i + 1, l)))
  console.log('')
  const devAlta = top.filter((l) => l.n >= 3 && pctDev(l) >= 10).sort((a, b) => pctDev(b) - pctDev(a))
  console.log(`DEVOLUÇÃO ALTA (≥10% do faturamento, 3+ vendas): ${devAlta.length} cliente(s)`)
  devAlta.slice(0, 10).forEach((l, i) => console.log(linha(i + 1, l)))
  console.log('')
  const resto = top.slice(20)
  console.log(`OUTROS ${resto.length} clientes: fat ${brl(resto.reduce((a, l) => a + l.fat, 0))} · lucro ${brl(resto.reduce((a, l) => a + l.lucro, 0))}`)
  const cl = linhas.filter((l) => l.n === 1).length
  console.log(`clientes de 1 compra só: ${cl} · com 5+ compras: ${linhas.filter((l) => l.n >= 5).length}`)
  console.log(`(leitura: ${((Date.now() - t0) / 1000).toFixed(1)}s)`)

  // Concentração: quanto do lucro vem dos 10 maiores
  const dez = top.slice(0, 10).reduce((a, l) => a + l.lucro, 0)
  console.log(`os 10 maiores clientes respondem por ${ps(tot.lucro ? (dez / tot.lucro) * 100 : 0)} do lucro · ${brl(dez)}`)
  // Pareto: quantos clientes somam 50% e 80% do lucro positivo
  const acum = []
  let soma = 0
  for (const l of top) { if (l.lucro <= 0) break; soma += l.lucro; acum.push({ l, soma }) }
  const positivos = soma
  const quantos = (alvo) => {
    const i = acum.findIndex((x) => x.soma >= positivos * alvo)
    return i < 0 ? acum.length : i + 1
  }
  console.log(`metade do lucro (50%) vem de ${quantos(0.5)} clientes · 80% vem de ${quantos(0.8)}`)
  console.log('')
  const porFat = [...linhas].sort((a, b) => b.fat - a.fat).slice(0, 10)
  console.log('TOP 10 POR FATURAMENTO (para ver quem compra muito e rende pouco):')
  porFat.forEach((l, i) => console.log(linha(i + 1, l)))
  process.exit(0)
}

// 1. quem é o cliente
const pessoas = await tudo((a, b) => s.from('pessoas')
  .select('id, nome, ativo, cidade').ilike('nome', `%${BUSCA}%`).order('id').range(a, b))
if (!pessoas.length) { console.log(`nenhuma pessoa com "${BUSCA}" no nome`); process.exit(0) }

const depositos = await tudo((a, b) => s.from('depositos').select('id, nome, loja_id').order('id').range(a, b))
const lojas = await tudo((a, b) => s.from('lojas').select('id, nome').order('id').range(a, b))
const nomeLoja = new Map(depositos.map((d) => [d.id, lojas.find((l) => l.id === d.loja_id)?.nome ?? d.nome]))

for (const pessoa of pessoas) {
  const vendas = await tudo((a, b) => s.from('vendas')
    .select('id, numero, created_at, total, status, uso_interno, origem, deposito_id')
    .eq('pessoa_id', pessoa.id).order('id').range(a, b))

  const ok = vendas.filter((v) => v.status === 'concluida')
  const ids = ok.map((v) => v.id)

  // itens + nome do produto + custo travado
  const linhas = []
  for (let i = 0; i < ids.length; i += 100) {
    const parte = ids.slice(i, i + 100)
    const { data: its, error } = await s.from('itens_venda')
      .select('id, venda_id, produto_id, quantidade, total_item, custo_unitario, produtos(nome, preco_custo)')
      .in('venda_id', parte).order('id').range(0, 4999)
    if (error) throw new Error(error.message)
    linhas.push(...(its ?? []))
  }
  const custoPorVenda = new Map()
  const itensPorVenda = new Map()
  for (const it of linhas) {
    const custo = Number(it.quantidade ?? 0) * Number(it.custo_unitario ?? it.produtos?.preco_custo ?? 0)
    custoPorVenda.set(it.venda_id, (custoPorVenda.get(it.venda_id) ?? 0) + custo)
    itensPorVenda.set(it.venda_id, [...(itensPorVenda.get(it.venda_id) ?? []), { ...it, custo }])
  }

  // devoluções do cliente (pela venda dele) + custo da peça que voltou pro estoque
  const devs = []
  for (let i = 0; i < ids.length; i += 100) {
    const { data } = await s.from('devolucoes')
      .select('id, venda_id, created_at, valor_total, tipo_credito, status')
      .in('venda_id', ids.slice(i, i + 100)).order('id').range(0, 999)
    devs.push(...(data ?? []))
  }
  const devOk = devs.filter((d) => d.status !== 'cancelada')
  const devIds = devOk.map((d) => d.id)
  const devItens = devIds.length
    ? await tudo((a, b) => s.from('itens_devolucao')
      .select('id, devolucao_id, produto_id, nome, quantidade, status_produto')
      .in('devolucao_id', devIds).order('id').range(a, b))
    : []
  const custoDeLinha = new Map(linhas.map((it) => [`${it.venda_id}|${it.produto_id}`, Number(it.custo_unitario ?? it.produtos?.preco_custo ?? 0)]))
  const custoDevolvido = new Map()
  for (const it of devItens) {
    // Mesma régua da view v_estorno_custo_devolucao (docs/mapa/regra-perda-e-devolucao.md):
    // só a peça que voltou ao estoque ('ok') devolve o custo. 'troca' vai para o
    // fornecedor e 'avaria' é perda — nas duas o custo fica na loja.
    if (it.status_produto !== 'ok') continue
    const dev = devOk.find((d) => d.id === it.devolucao_id)
    const c = Number(it.quantidade ?? 0) * (custoDeLinha.get(`${dev?.venda_id}|${it.produto_id}`) ?? 0)
    custoDevolvido.set(it.devolucao_id, (custoDevolvido.get(it.devolucao_id) ?? 0) + c)
  }
  const devPorMes = new Map()
  const custoDevPorMes = new Map()
  for (const d of devOk) {
    const k = mesSP(d.created_at)
    devPorMes.set(k, (devPorMes.get(k) ?? 0) + Number(d.valor_total ?? 0))
    custoDevPorMes.set(k, (custoDevPorMes.get(k) ?? 0) + (custoDevolvido.get(d.id) ?? 0))
  }

  const vendasOk = ok.map((v) => {
    const custo = custoPorVenda.get(v.id) ?? 0
    const fat = Number(v.total ?? 0)
    return {
      ...v,
      loja: nomeLoja.get(v.deposito_id) ?? '(sem loja)',
      fat, custo, lucro: fat - custo,
      sige: v.origem === 'sige',
      semItens: !itensPorVenda.has(v.id),
    }
  }).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))

  const soma = (arr) => arr.reduce((t, l) => ({ fat: t.fat + l.fat, custo: t.custo + l.custo, lucro: t.lucro + l.lucro, n: t.n + 1 }), { fat: 0, custo: 0, lucro: 0, n: 0 })

  console.log('='.repeat(86))
  console.log(`${pessoa.nome}  (${pessoa.id})${pessoa.cidade ? ' · ' + pessoa.cidade : ''}${pessoa.ativo ? '' : ' · INATIVO'}`)
  if (!vendasOk.length) { console.log('sem venda concluída no histórico'); console.log(''); continue }

  const devTotal = [...devPorMes.values()].reduce((a, b) => a + b, 0)
  const custoDevTotal = [...custoDevolvido.values()].reduce((a, b) => a + b, 0)
  const t = soma(vendasOk)
  const app = soma(vendasOk.filter((v) => !v.sige))
  const sige = soma(vendasOk.filter((v) => v.sige))
  const lucroReal = t.lucro - devTotal + custoDevTotal
  console.log(`Histórico: ${dia(vendasOk[0].created_at)} → ${dia(vendasOk.at(-1).created_at)} · ${t.n} venda(s)`)
  console.log('')
  console.log(`LUCRO REAL DO CLIENTE (histórico inteiro): ${brl(lucroReal)} · margem ${ps(t.fat ? (lucroReal / t.fat) * 100 : 0)}`)
  console.log(`  faturamento ${brl(t.fat)} − custo da mercadoria ${brl(t.custo)} = lucro das vendas ${brl(t.lucro)}`)
  if (devTotal) {
    console.log(`  devoluções: ${brl(devTotal)} de venda desfeita (${brl(custoDevTotal)} em peça que voltou pro estoque)`)
    console.log(`  → lucro real = ${brl(t.lucro)} − ${brl(devTotal)} + ${brl(custoDevTotal)} = ${brl(lucroReal)}`)
  }
  console.log(`  só TecnoCell (app): ${app.n} venda(s) · fat ${brl(app.fat)} · lucro ${brl(app.lucro)}`)
  if (sige.n) console.log(`  só histórico SIGE:  ${sige.n} venda(s) · fat ${brl(sige.fat)} · lucro ${brl(sige.lucro)}`)
  console.log('')

  const porMes = new Map()
  for (const l of vendasOk) {
    const k = mesSP(l.created_at)
    const r = porMes.get(k) ?? { fat: 0, custo: 0, lucro: 0, n: 0 }
    r.fat += l.fat; r.custo += l.custo; r.lucro += l.lucro; r.n++
    porMes.set(k, r)
  }
  console.log('POR MÊS (lucro já sem as devoluções do mês):')
  for (const [k, r] of [...porMes].sort()) {
    const dev = devPorMes.get(k) ?? 0
    const cdev = custoDevPorMes.get(k) ?? 0
    const lucro = r.lucro - dev + cdev
    console.log(`  ${k} · ${String(r.n).padStart(3)} venda(s) · fat ${campos(r.fat, 12)} · custo ${campos(r.custo, 11)} · lucro ${campos(lucro, 11)} · ${ps(r.fat ? (lucro / r.fat) * 100 : 0).padStart(6)}${dev ? `  (devolvido ${brl(dev)})` : ''}`)
  }
  console.log('')

  const porLoja = new Map()
  for (const l of vendasOk) {
    const r = porLoja.get(l.loja) ?? { fat: 0, custo: 0, lucro: 0, n: 0 }
    r.fat += l.fat; r.custo += l.custo; r.lucro += l.lucro; r.n++
    porLoja.set(l.loja, r)
  }
  console.log('POR LOJA:')
  for (const [k, r] of porLoja) console.log(`  ${k} · ${r.n} venda(s) · fat ${brl(r.fat)} · custo ${brl(r.custo)} · lucro ${brl(r.lucro)} · ${ps(r.fat ? (r.lucro / r.fat) * 100 : 0)}`)
  console.log('')

  console.log('ÚLTIMAS 20 VENDAS:')
  for (const l of [...vendasOk].reverse().slice(0, 20)) {
    const its = (itensPorVenda.get(l.id) ?? []).map((i) => `${i.quantidade}× ${String(i.produtos?.nome ?? '(produto apagado)').slice(0, 32)}`).join(' + ')
    console.log(`  ${dia(l.created_at)} · venda ${l.numero}${l.sige ? ' (SIGE)' : ''} · ${l.loja} · fat ${brl(l.fat)} − custo ${brl(l.custo)} = ${brl(l.lucro)}`)
    console.log(`     ${its || '⚠️ SEM ITENS LANÇADOS'}`)
  }
  console.log('')

  const top = [...vendasOk].sort((a, b) => b.lucro - a.lucro).slice(0, 5)
  console.log('MAIORES LUCROS:')
  for (const l of top) console.log(`  ${dia(l.created_at)} · venda ${l.numero} · lucro ${brl(l.lucro)} (fat ${brl(l.fat)}) · ${ps(l.fat ? (l.lucro / l.fat) * 100 : 0)}`)
  console.log('')

  // --varejo: "e se tudo fosse no preço de varejo?" — usa a tabela VAREJO
  // (itens_tabela_preco); produto sem preço lá cai no produtos.preco do cadastro.
  if (process.argv.includes('--varejo')) {
    const tabelas = await tudo((a, b) => s.from('tabelas_preco').select('id, nome').order('id').range(a, b))
    const tabVarejo = tabelas.find((t) => t.nome?.toUpperCase() === 'VAREJO')
    const prods = [...new Set(linhas.map((i) => i.produto_id).filter(Boolean))]
    const precoTab = (tabId) => {
      const m = new Map()
      return (async () => {
        if (!tabId) return m
        for (let i = 0; i < prods.length; i += 100) {
          const { data } = await s.from('itens_tabela_preco')
            .select('produto_id, preco, quantidade_minima').eq('tabela_id', tabId)
            .in('produto_id', prods.slice(i, i + 100)).order('id').range(0, 4999)
          for (const x of data ?? []) if (!m.has(x.produto_id)) m.set(x.produto_id, Number(x.preco))
        }
        return m
      })()
    }
    const varejo = await precoTab(tabVarejo?.id)
    const precoVarejo = (it) => varejo.get(it.produto_id) ?? Number(it.produtos?.preco ?? 0)
    let fatVarejo = 0
    for (const it of linhas) fatVarejo += Number(it.quantidade ?? 0) * precoVarejo(it)
    // devolução: a peça que voltou vale, no varejo, o preço de varejo dela
    let devVarejo = 0
    for (const it of devItens) {
      const dev = devOk.find((d) => d.id === it.devolucao_id)
      if (!dev) continue
      const ref = linhas.find((l) => l.venda_id === dev.venda_id && l.produto_id === it.produto_id)
      devVarejo += ref ? Number(it.quantidade ?? 0) * precoVarejo(ref) : Number(dev.valor_total ?? 0)
    }
    const brutoItens = linhas.reduce((a, it) => a + Number(it.total_item ?? 0), 0)
    const descontoDado = brutoItens - t.fat
    const lucroVarejoBruto = fatVarejo - t.custo
    const lucroVarejoDev = fatVarejo - t.custo - devVarejo + custoDevTotal
    console.log(`E SE FOSSE VAREJO (tabela ${tabVarejo?.nome ?? 'produtos.preco'}):`)
    console.log(`  faturamento a varejo ${brl(fatVarejo)} · custo ${brl(t.custo)} → LUCRO ${brl(lucroVarejoBruto)} · margem ${ps(fatVarejo ? (lucroVarejoBruto / fatVarejo) * 100 : 0)}`)
    console.log(`  com as mesmas devoluções a preço de varejo (${brl(devVarejo)}): lucro ${brl(lucroVarejoDev)} · margem ${ps(fatVarejo ? (lucroVarejoDev / fatVarejo) * 100 : 0)}`)
    console.log(`  hoje o cliente paga ${ps(t.fat && fatVarejo ? (t.fat / fatVarejo) * 100 : 0)} do varejo (${brl(t.fat)} de ${brl(fatVarejo)})${descontoDado ? ` · descontos dados: ${brl(descontoDado)}` : ''}`)
    console.log('')
  }
}
