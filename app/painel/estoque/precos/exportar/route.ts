import { createServiceClient, fetchAll, fetchAllIn, requirePermissao } from '@/lib/supabase/server'
import { hojeSP } from '@/lib/utils'
import { problemasDaEscada } from '@/lib/escada-preco'
import ExcelJS from 'exceljs'
import type { NextRequest } from 'next/server'

// Baixa a lista de Preços fora da escada em Excel, do jeito que está na tela: uma
// aba por faixa de urgência (vende no custo / tabela 1 no custo / tabela 1 acima do
// varejo), mais a lista inteira em ordem e uma aba de resumo.
//
// Serve para quem quiser abrir em OUTRO computador: é só clicar em "Baixar em
// Excel" na tela e o arquivo sai com a data do dia — sempre igual à lista de agora.
// Respeita o filtro de estoque da tela (`?estoque=1`).
export async function GET(req: NextRequest) {
  try {
    await requirePermissao('estoque')
  } catch {
    return new Response('Sem permissão.', { status: 403 })
  }

  const sp = req.nextUrl.searchParams
  const soComEstoque = sp.get('estoque') !== '0'
  const supabase = await createServiceClient()

  type LinhaPend = {
    produto_id: string
    nome: string
    categoria: string | null
    custo: number | null
    atacado1: number | null
    atacado2: number | null
    varejo: number | null
    estoque: number | null
  }
  const pend = await fetchAll<LinhaPend>((from, to) =>
    supabase
      .from('v_escada_pendente')
      .select('produto_id, nome, categoria, custo, atacado1, atacado2, varejo, estoque')
      .order('produto_id')
      .range(from, to) as unknown as PromiseLike<{ data: LinhaPend[] | null }>,
  )

  const ids = pend.map((p) => p.produto_id)
  const prods = await fetchAllIn<{ id: string; codigo: string | null }>(ids, (chunk, from, to) =>
    supabase.from('produtos').select('id, codigo').in('id', chunk).range(from, to) as unknown as PromiseLike<{ data: { id: string; codigo: string | null }[] | null }>,
  )
  const codigoDe = new Map(prods.map((p) => [p.id, p.codigo]))
  const n = (v: number | null | undefined) => Number(v ?? 0)

  const itens = pend
    .map((p) => {
      const c = n(p.custo), a1 = n(p.atacado1), va = n(p.varejo)
      const problemas = problemasDaEscada(p).map((x) => x.texto).join(' ')
      const faixa = c > 0 && va > 0 && va <= c ? 1 : c > 0 && a1 > 0 && a1 <= c ? 2 : 3
      const rot = faixa === 1 ? 'Vende no custo ou abaixo' : faixa === 2 ? 'Tabela 1 no custo ou abaixo' : 'Tabela 1 acima do varejo'
      const grav = faixa === 1 ? c - va : faixa === 2 ? c - a1 : a1 - va
      return {
        produto_id: p.produto_id,
        codigo: codigoDe.get(p.produto_id) ?? '',
        nome: p.nome,
        categoria: p.categoria ?? '',
        custo: c,
        atacado1: a1,
        atacado2: n(p.atacado2),
        varejo: va,
        estoque: n(p.estoque),
        faixa,
        rot,
        grav,
        problemas,
      }
    })
    .filter((p) => (soComEstoque ? p.estoque > 0 : true))

  itens.sort((a, b) => a.faixa - b.faixa || (b.estoque > 0 ? 1 : 0) - (a.estoque > 0 ? 1 : 0) || b.grav - a.grav || a.nome.localeCompare(b.nome))

  const wb = new ExcelJS.Workbook()
  wb.creator = 'TecnoCell'
  const CAB = ['Ordem', 'Urgência', 'Código', 'Produto', 'Categoria', 'Custo', 'Tabela 1', 'Tabela 2', 'Varejo', 'Estoque', 'O que está errado', 'Anotação']
  const LARG = [7, 26, 15, 52, 18, 11, 11, 11, 11, 10, 30, 28]

  const aba = (nome: string, linhas: typeof itens) => {
    const ws = wb.addWorksheet(nome)
    ws.columns = CAB.map((c, i) => ({ header: c, key: `c${i}`, width: LARG[i] }))
    ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } }
    ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1B6CA8' } }
    ws.views = [{ state: 'frozen', ySplit: 1 }]
    linhas.forEach((p, i) => {
      const row = ws.addRow({
        c0: i + 1,
        c1: p.rot,
        c2: p.codigo,
        c3: p.nome,
        c4: p.categoria,
        c5: p.custo,
        c6: p.atacado1,
        c7: p.atacado2,
        c8: p.varejo,
        c9: p.estoque,
        c10: p.problemas,
        c11: '',
      })
      for (const col of ['c5', 'c6', 'c7', 'c8']) row.getCell(col).numFmt = '#,##0.00'
      if (p.estoque > 0) row.getCell('c9').font = { bold: true }
      if (p.faixa === 1) row.getCell('c1').font = { bold: true, color: { argb: 'FFB23B32' } }
    })
    ws.autoFilter = { from: 'A1', to: 'L1' }
  }

  const f1 = itens.filter((p) => p.faixa === 1)
  const f2 = itens.filter((p) => p.faixa === 2)
  const f3 = itens.filter((p) => p.faixa === 3)
  aba('1 - vende no custo', f1)
  aba('2 - tabela 1 no custo', f2)
  aba('3 - tabela 1 acima do varejo', f3)
  aba('Tudo em ordem', itens)

  const resumo = wb.addWorksheet('Resumo')
  resumo.columns = [
    { header: 'Faixa', key: 'f', width: 8 },
    { header: 'O que é', key: 'o', width: 32 },
    { header: 'Peças', key: 'p', width: 10 },
    { header: 'Com estoque', key: 'e', width: 13 },
    { header: 'O que fazer', key: 'q', width: 60 },
  ]
  resumo.getRow(1).font = { bold: true }
  resumo.addRow({ f: '1', o: 'Vende no custo ou abaixo dele', p: f1.length, e: f1.filter((p) => p.estoque > 0).length, q: 'Subir o varejo acima do custo ou corrigir o custo' })
  resumo.addRow({ f: '2', o: 'Tabela 1 no custo ou abaixo', p: f2.length, e: f2.filter((p) => p.estoque > 0).length, q: 'Subir a tabela 1 acima do custo ou corrigir o custo' })
  resumo.addRow({ f: '3', o: 'Tabela 1 acima do varejo', p: f3.length, e: f3.filter((p) => p.estoque > 0).length, q: 'Baixar a tabela 1 ou subir o varejo: escolher o lado' })
  resumo.addRow({ f: '', o: 'Total', p: itens.length, e: itens.filter((p) => p.estoque > 0).length, q: '' })
  resumo.addRow([])
  resumo.addRow({ f: 'Regra', o: 'custo < tabela 1 < tabela 2 < varejo (cada degrau acima do anterior)' })
  resumo.addRow({ f: 'Filtro', o: soComEstoque ? 'só quem tem estoque' : 'todo o catálogo' })
  resumo.addRow({ f: 'Como corrigir', o: 'No app: Estoque > Preços fora da escada. Buscar pelo código, mudar o valor e Salvar preço.' })
  resumo.addRow({ f: 'Gerado em', o: new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) })
  for (const c of ['c1', 'c5', 'c6', 'c7', 'c8']) resumo.getColumn(c).width = c === 'c1' ? 42 : 12

  const buf = await wb.xlsx.writeBuffer()
  return new Response(buf, {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="escada-preco-${hojeSP()}.xlsx"`,
      'Cache-Control': 'no-store',
    },
  })
}
