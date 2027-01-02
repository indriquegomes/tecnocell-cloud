// A conta de META e COMISSÃO do mês — parte PURA (sem banco), para poder ser testada.
// Quem busca os dados é lib/comissao-mes.ts; a tela Financeiro → Comissão e o aviso de
// pagamento da meta usam o mesmo caminho, então não há segunda conta para divergir.
//
//   META     = % da faixa batida, conferida na VENDA BRUTA da loja.
//   COMISSÃO = % de Configurações (pdv.comissao_percentual) sobre a venda bruta MENOS
//              as devoluções das vendas do mês.
// Cada loja divide com as vendedoras dela, em partes iguais. Loja fora da escada do mês
// (ou sem time) fica fora da conta.

export type Escada = { granada: number; esmeralda: number; diamante: number; joalheria: number }
export type Metas = { percentuais: Record<string, number>; comissao?: number; lojas: Record<string, Escada> }
export type Faixa = [string, number]

export type LancadoComissao = {
  pessoa_nome: string | null
  loja_id: string | null
  valor: number | null
  data_vencimento: string | null
  categoria: string | null
}

export type LinhaLoja = {
  loja: { id: string; nome: string }
  vendaBruta: number
  devolvido: number
  batida: Faixa | null
  proxima: Faixa | null
  valorMeta: number
  valorComissao: number
  vendedoras: string[]
  metaCada: number
  comissaoCada: number
  jaLancado: LancadoComissao[]
}

const dois = (n: number) => String(n).padStart(2, '0')
const centavos = (v: number) => Math.round(v * 100) / 100

// A META do mês é paga ATÉ O DIA 5 do mês seguinte (regra do dono: "a meta é paga até o
// dia 5 ou antes"). Se o dia 5 cair em domingo ou feriado, vence no último dia útil
// antes dele — a loja não abre no domingo e a data não pode cair num dia sem expediente.
// Antes desta data o vencimento era o último dia do próprio mês (31/12); o dono corrigiu
// em 02/01/2027: o mês fecha e a meta é paga no começo do mês seguinte.
// A DESPESA é do MÊS DA META (competência), não do mês do pagamento: a meta de dezembro
// sai do resultado de dezembro mesmo sendo paga em janeiro.
// A COMISSÃO vence no dia 20 do mês seguinte (ou no dia útil anterior) porque só é
// definitiva depois das trocas: em 2026 o dia 20/11 é feriado (Consciência Negra).
export function datasDePagamento(mes: string, mesSeguinte: string) {
  const [proxAno, proxMes] = mesSeguinte.split('-').map(Number)
  const feriados = new Set([`${proxAno}-11-02`, `${proxAno}-11-15`, `${proxAno}-11-20`, `${proxAno}-12-25`, `${proxAno}-01-01`])
  const ehUtil = (iso: string) => {
    const d = new Date(`${iso}T12:00:00Z`)
    if (d.getUTCDay() === 0) return false
    return !feriados.has(iso)
  }
  let dia5 = `${proxAno}-${dois(proxMes)}-05`
  for (let dia = 5; dia >= 1; dia--) {
    const iso = `${proxAno}-${dois(proxMes)}-${dois(dia)}`
    if (ehUtil(iso)) { dia5 = iso; break }
  }
  let dia20 = `${proxAno}-${dois(proxMes)}-20`
  for (let dia = 20; dia >= 15; dia--) {
    const iso = `${proxAno}-${dois(proxMes)}-${dois(dia)}`
    if (ehUtil(iso)) { dia20 = iso; break }
  }
  return { meta: dia5, dia20 }
}

export type EntradaDaLoja = {
  lojas: { id: string; nome: string }[]
  metas: Metas
  time: Record<string, string[]>
  comissaoFracao: number
  /** Vendas concluídas do mês (id, total, depósito). */
  vendas: { id: string; total: number | null; deposito_id: string | null }[]
  /** depósito → loja. */
  lojaDoDeposito: Map<string, string | null>
  /** Devoluções de qualquer mês; só as das vendas do mês entram (venda fora do mapa é ignorada). */
  devolucoes: { venda_id: string | null; valor_total: number | null }[]
  /** Lançamentos de Comissão já existentes com vencimento no mês seguinte. */
  lancados: LancadoComissao[]
}

export function linhasDoMes({ lojas, metas, time, comissaoFracao, vendas, lojaDoDeposito, devolucoes, lancados }: EntradaDaLoja): LinhaLoja[] {
  const bruto: Record<string, number> = {}
  const lojaDaVenda = new Map<string, string | null>()
  for (const v of vendas) {
    const loja = v.deposito_id ? (lojaDoDeposito.get(v.deposito_id) ?? null) : null
    lojaDaVenda.set(v.id, loja)
    if (!loja) continue
    bruto[loja] = (bruto[loja] ?? 0) + Number(v.total ?? 0)
  }
  const devolvido: Record<string, number> = {}
  for (const d of devolucoes) {
    const loja = d.venda_id ? lojaDaVenda.get(d.venda_id) : null
    if (!loja) continue
    devolvido[loja] = (devolvido[loja] ?? 0) + Number(d.valor_total ?? 0)
  }

  return lojas.filter((l) => metas.lojas[l.id]).map((loja) => {
    const escada = metas.lojas[loja.id]
    const faixas: Faixa[] = [
      ['Granada', Number(escada.granada)],
      ['Esmeralda', Number(escada.esmeralda)],
      ['Diamante', Number(escada.diamante)],
      ['Joalheria', Number(escada.joalheria)],
    ]
    const vendaBruta = bruto[loja.id] ?? 0
    const batida = faixas.filter(([, alvo]) => vendaBruta >= alvo).pop() ?? null
    const proxima = faixas.find(([, alvo]) => vendaBruta < alvo) ?? null
    const valorMeta = batida ? centavos(batida[1] * (metas.percentuais[batida[0].toLowerCase()] ?? 0)) : 0
    const valorComissao = centavos((vendaBruta - (devolvido[loja.id] ?? 0)) * comissaoFracao)
    const vendedoras = (time[loja.id] ?? []).filter(Boolean)
    const metaCada = vendedoras.length ? centavos(valorMeta / vendedoras.length) : 0
    const comissaoCada = vendedoras.length ? centavos(valorComissao / vendedoras.length) : 0
    const jaLancado = lancados.filter((l) => l.loja_id === loja.id)
    return { loja, vendaBruta, devolvido: devolvido[loja.id] ?? 0, batida, proxima, valorMeta, valorComissao, vendedoras, metaCada, comissaoCada, jaLancado }
  })
}
