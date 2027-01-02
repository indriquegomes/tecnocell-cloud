import { formatBRL } from '@/lib/utils'
import { calcularComissaoDoMes } from '@/lib/comissao-mes'
import { FinanceiroTabs } from '../FinanceiroTabs'
import { BotaoLancarComissao } from './BotaoLancarComissao'

// COMISSÃO DO MÊS — a conta inteira numa tela.
//
// O CÁLCULO mora em lib/comissao-mes.ts: um lugar só, usado por esta tela e pelo aviso
// de pagamento da meta. Regra do dono:
//   META     = % da faixa batida, conferida na VENDA BRUTA da loja. Paga no último dia do mês.
//   COMISSÃO = % de Configurações (pdv.comissao_percentual, 0,5) sobre a venda bruta
//              MENOS as devoluções do mês. Paga no dia 20 do mês seguinte, depois das trocas.
// Cada loja divide com as vendedoras dela, em partes iguais. Loja fora da escada do mês
// (ou sem time cadastrado) não aparece — Teresópolis não tem meta nem comissão, e isso
// é regra do dono, não ausência de cadastro: ver AGENTS.md seção 10.

function nomeMes(mes: string) {
  const [ano, m] = mes.split('-').map(Number)
  const nomes = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
  return `${nomes[m - 1]}/${ano}`
}

export default async function ComissaoPage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const { mes: mesPedido } = await searchParams
  const hoje = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
  const mes = /^\d{4}-\d{2}$/.test(mesPedido ?? '') ? mesPedido! : hoje.slice(0, 7)
  const dados = await calcularComissaoDoMes(mes)

  if (!dados) {
    return (
      <div className="space-y-4">
        <h2 className="text-2xl font-bold text-gray-900">Comissão do mês</h2>
        <FinanceiroTabs active="lancamentos" />
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Não há metas cadastradas para {nomeMes(mes)}. Cadastre a escada do mês em <b>configurações</b> com a chave
          {' '}<code>metas_comissao:{mes}</code> para a tela calcular.
        </div>
      </div>
    )
  }

  const { metas, comissaoFracao, datas, linhas, lancados, mesSeguinte } = dados

  const fmt = (v: number) => formatBRL(v)
  const totalMeta = linhas.reduce((s, l) => s + l.valorMeta, 0)
  const totalComissao = linhas.reduce((s, l) => s + l.valorComissao, 0)
  const jaLancadoTotal = lancados.reduce((s, l) => s + Number(l.valor ?? 0), 0)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">Comissão do mês</h2>
          <p className="text-sm text-gray-500">
            Meta conferida na venda bruta · comissão sobre a venda bruta menos devolução · cada loja divide com as suas vendedoras
          </p>
        </div>
        <form className="flex items-end gap-2">
          <label className="text-xs font-medium text-gray-600">
            Mês
            <input type="month" name="mes" defaultValue={mes} className="field mt-1" />
          </label>
          <button type="submit" className="rounded-lg border border-gray-200 px-3 py-2 text-sm font-semibold text-gray-600 hover:bg-gray-50 transition">Ver</button>
        </form>
      </div>

      <FinanceiroTabs active="lancamentos" />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <p className="text-[11px] font-semibold uppercase text-gray-500">Venda bruta do mês</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-gray-900">{fmt(linhas.reduce((s, l) => s + l.vendaBruta, 0))}</p>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <p className="text-[11px] font-semibold uppercase text-gray-500">Meta a pagar</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-[#1B6CA8]">{fmt(totalMeta)}</p>
          <p className="text-[11px] text-gray-500">vence {datas.meta.split('-').reverse().join('/')}</p>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <p className="text-[11px] font-semibold uppercase text-gray-500">Comissão a pagar</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-[#F47920]">{fmt(totalComissao)}</p>
          <p className="text-[11px] text-gray-500">vence {datas.dia20.split('-').reverse().join('/')}</p>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <p className="text-[11px] font-semibold uppercase text-gray-500">Já lançado</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-gray-900">{fmt(jaLancadoTotal)}</p>
          <p className="text-[11px] text-gray-500">{lancados.length} lançamentos em {nomeMes(mesSeguinte)}</p>
        </div>
      </div>

      {linhas.map((l) => (
        <div key={l.loja.id} className="rounded-2xl border border-gray-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-5 py-4">
            <div>
              <p className="text-base font-bold text-gray-900">{l.loja.nome}</p>
              <p className="text-xs text-gray-500">
                {l.batida
                  ? <>Bateu <b>{l.batida[0]}</b> — {((metas.percentuais[l.batida[0].toLowerCase()] ?? 0) * 100).toFixed(1)}% de {fmt(l.batida[1])}</>
                  : <>Nenhuma faixa batida{l.proxima ? ` — faltaram ${fmt(l.proxima[1] - l.vendaBruta)} para ${l.proxima[0]}` : ''}</>}
                {l.batida && l.proxima ? ` · próxima ${l.proxima[0]} em ${fmt(l.proxima[1])} (faltam ${fmt(l.proxima[1] - l.vendaBruta)})` : ''}
              </p>
            </div>
            <div className="flex gap-6 text-right">
              <div>
                <p className="text-[11px] uppercase text-gray-500">Venda bruta</p>
                <p className="font-bold tabular-nums text-gray-900">{fmt(l.vendaBruta)}</p>
              </div>
              <div>
                <p className="text-[11px] uppercase text-gray-500">Devoluções</p>
                <p className="font-bold tabular-nums text-red-600">{fmt(l.devolvido)}</p>
              </div>
              <div>
                <p className="text-[11px] uppercase text-gray-500">Meta</p>
                <p className="font-bold tabular-nums text-[#1B6CA8]">{fmt(l.valorMeta)}</p>
              </div>
              <div>
                <p className="text-[11px] uppercase text-gray-500">Comissão</p>
                <p className="font-bold tabular-nums text-[#F47920]">{fmt(l.valorComissao)}</p>
              </div>
            </div>
          </div>
          <div className="px-5 py-4">
            {l.vendedoras.length === 0 ? (
              <p className="text-sm text-amber-700">
                Nenhuma vendedora cadastrada para esta loja. Cadastre em <code>configuracoes</code>, chave <code>time_comissao</code>.
              </p>
            ) : (
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-100 text-left text-xs uppercase text-gray-500">
                    <th className="py-2 pr-3">Vendedora</th>
                    <th className="py-2 pr-3 text-right">Meta</th>
                    <th className="py-2 pr-3 text-right">Comissão</th>
                    <th className="py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {l.vendedoras.map((nome) => (
                    <tr key={nome}>
                      <td className="py-2 pr-3 text-gray-800">{nome}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{fmt(l.metaCada)}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{fmt(l.comissaoCada)}</td>
                      <td className="py-2 text-right font-semibold tabular-nums text-gray-900">{fmt(l.metaCada + l.comissaoCada)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <p className="text-[11px] text-gray-400">
                Meta vence {datas.meta.split('-').reverse().join('/')} · comissão vence {datas.dia20.split('-').reverse().join('/')}.
                A comissão é provisória até o dia 20 — devolução de venda do mês reduz o valor.
              </p>
              <BotaoLancarComissao lojaId={l.loja.id} mes={mes} vendedoras={l.vendedoras} metaCada={l.metaCada} comissaoCada={l.comissaoCada} jaLancado={l.jaLancado.length > 0} rotuloMeta={l.batida?.[0] ?? null} vencMeta={datas.meta} vencComissao={datas.dia20} />
            </div>
          </div>
        </div>
      ))}

      <p className="text-xs text-gray-400">
        Fórmula: meta = percentual da faixa batida × valor da faixa. Comissão = {String(Math.round(comissaoFracao * 10000) / 100).replace('.', ',')}% × (venda bruta − devoluções das vendas do mês).
        Divisão igual entre as vendedoras da loja. As escadas do mês estão em <code>metas_comissao:{mes}</code>.
      </p>
    </div>
  )
}
