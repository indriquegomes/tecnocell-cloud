import { createServiceClient, fetchAll } from '@/lib/supabase/server'
import {
  datasDePagamento,
  linhasDoMes,
  type LancadoComissao,
  type LinhaLoja,
  type Metas,
} from '@/lib/comissao-calculo'

// Busca os dados do mês e entrega a conta pronta. A conta em si (pura, testável) mora em
// lib/comissao-calculo.ts; aqui é só leitura do banco.
//
// As escadas ficam em `configuracoes`, chave `metas_comissao:<AAAA-MM>`; o time em
// `time_comissao:<AAAA-MM>`, caindo para `time_comissao`. O percentual é UM só, o de
// Configurações (`pdv.comissao_percentual`, 0,5 = meio por cento) — o campo `comissao`
// dentro do JSON de metas é reserva de mês antigo, gravado antes dessa unificação.
//
// A loja que aparece na escada do mês é a loja que tem meta e comissão. Teresópolis
// não entra nessas chaves (regra do dono, AGENTS.md seção 10): acrescentar a loja
// aqui é criar meta e comissão onde não deve existir.

export type { Escada, Faixa, LancadoComissao, LinhaLoja, Metas } from '@/lib/comissao-calculo'
export { datasDePagamento } from '@/lib/comissao-calculo'

export type ComissaoDoMes = {
  mes: string
  mesSeguinte: string
  metas: Metas
  comissaoFracao: number
  datas: { meta: string; dia20: string }
  linhas: LinhaLoja[]
  lancados: LancadoComissao[]
}

const dois = (n: number) => String(n).padStart(2, '0')

export async function calcularComissaoDoMes(mes: string): Promise<ComissaoDoMes | null> {
  const supabase = await createServiceClient()
  const [ano, mm] = mes.split('-').map(Number)
  const inicio = `${mes}-01`
  const mesSeguinte = mm === 12 ? `${ano + 1}-01` : `${ano}-${dois(mm + 1)}`
  const proxInicio = `${mesSeguinte}-01`
  const [anoSeg, mesSeg] = mesSeguinte.split('-').map(Number)
  const fimDoSeguinte = mesSeg === 12 ? `${anoSeg + 1}-01-01` : `${anoSeg}-${dois(mesSeg + 1)}-01`
  const datas = datasDePagamento(mes, mesSeguinte)

  const [{ data: lojas }, { data: cfgMetas }, { data: cfgTimeMes }, { data: cfgTime }, { data: cfgPdv }] = await Promise.all([
    supabase.from('lojas').select('id, nome').eq('ativa', true).order('nome'),
    supabase.from('configuracoes').select('valor').eq('chave', `metas_comissao:${mes}`).maybeSingle(),
    supabase.from('configuracoes').select('valor').eq('chave', `time_comissao:${mes}`).maybeSingle(),
    supabase.from('configuracoes').select('valor').eq('chave', 'time_comissao').maybeSingle(),
    supabase.from('configuracoes').select('valor').eq('chave', 'pdv').maybeSingle(),
  ])

  const metas = (cfgMetas?.valor ?? null) as Metas | null
  if (!metas) return null

  const time = ((cfgTimeMes?.valor ?? cfgTime?.valor ?? {}) as Record<string, string[]>)
  const pctConfig = Number((cfgPdv?.valor as { comissao_percentual?: number } | null)?.comissao_percentual ?? 0)
  const comissaoFracao = pctConfig > 0 ? pctConfig / 100 : Number(metas.comissao ?? 0)

  const { data: deps } = await supabase.from('depositos').select('id, loja_id')
  const lojaDoDeposito = new Map((deps ?? []).map((d) => [d.id, d.loja_id as string | null]))
  const vendas = await fetchAll<{ id: string; total: number | null; deposito_id: string | null }>((from, to) =>
    supabase.from('vendas').select('id, total, deposito_id').gte('data', inicio).lt('data', proxInicio).eq('status', 'concluida').range(from, to))
  const devolucoes = await fetchAll<{ venda_id: string | null; valor_total: number | null }>((from, to) =>
    supabase.from('devolucoes').select('venda_id, valor_total').range(from, to))
  const lancados = await fetchAll<LancadoComissao>((from, to) =>
    supabase.from('lancamentos').select('pessoa_nome, loja_id, valor, data_vencimento, categoria')
      .eq('tipo', 'pagar').eq('categoria', 'Comissão').gte('data_vencimento', `${mesSeguinte}-01`).lt('data_vencimento', fimDoSeguinte).range(from, to))

  const linhas = linhasDoMes({
    lojas: (lojas ?? []) as { id: string; nome: string }[],
    metas,
    time,
    comissaoFracao,
    vendas,
    lojaDoDeposito,
    devolucoes,
    lancados,
  })

  return { mes, mesSeguinte, metas, comissaoFracao, datas, linhas, lancados }
}
