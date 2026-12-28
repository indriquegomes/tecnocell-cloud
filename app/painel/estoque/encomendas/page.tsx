import { createServiceClient, fetchAll } from '@/lib/supabase/server'
import { lojasDoUsuario } from '@/lib/lojas-usuario'
import { formatBRL, formatDate, hojeSP } from '@/lib/utils'
import { BotaoCancelar } from '../../encomendas/BotaoCancelar'
import { BotaoEntregue } from '../../encomendas/BotaoEntregue'
import { STATUS_LABEL, STATUS_CLS, arquivarVencidas, diasParaArquivar, estaArquivada, DIAS_CARENCIA } from '@/lib/encomendas'
import { TUTORIAL_ENCOMENDAS } from '@/lib/ajuda-encomendas'

type Encomenda = {
  id: string; pessoa_nome: string; item_nome: string; temporario: boolean;
  quantidade: number; valor_venda: number | null; custo: number | null;
  sinal: number; status: string; loja_id: string | null; observacoes: string | null;
  created_at: string; chegou_em: string | null; entregue_em: string | null;
  arquivada_em: string | null; motivo_cancelamento: string | null;
  cliente_avisado_em: string | null; sinal_destino: string | null;
}

const FILTROS = ['aberta', 'comprada', 'aprovada', 'entregue', 'cancelada', 'arquivada'] as const

export default async function EncomendasPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status } = await searchParams
  const supabase = await createServiceClient()
  const { ativa, todas } = await lojasDoUsuario().catch(() => ({ ativa: null, todas: true }))
  const hoje = hojeSP()

  // Concluída há mais de um mês sai das telas sozinha (o registro fica: arquivada, não
  // apagada). Sinal sem destino NÃO é arquivado — dinheiro devido ao cliente segue à vista.
  await arquivarVencidas(supabase, hoje).catch(() => 0)

  const encomendas = await fetchAll<Encomenda>((from, to) => {
    let q = supabase.from('encomendas')
      .select('id, pessoa_nome, item_nome, temporario, quantidade, valor_venda, custo, sinal, status, loja_id, observacoes, created_at, chegou_em, entregue_em, arquivada_em, motivo_cancelamento, cliente_avisado_em, sinal_destino')
      .order('created_at', { ascending: false }).range(from, to)
    if (!todas && ativa?.id) q = q.eq('loja_id', ativa.id)
    return q
  })

  const vivas = encomendas.filter((e) => !estaArquivada(e.status, e.arquivada_em))
  const filtradas = status && status !== 'todas' ? encomendas.filter((e) => e.status === status) : vivas
  const contagem: Record<string, number> = Object.fromEntries(FILTROS.map((f) => [f, encomendas.filter((e) => e.status === f).length]))

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-gray-900">📦 Encomendas</h2>
        <p className="mt-0.5 text-sm text-gray-500">
          Da compra no fornecedor até o cliente levar. Entregue fica {DIAS_CARENCIA} dias no sistema e depois sai das telas sozinha,
          mas o registro fica guardado.
        </p>
      </div>

      {/* Tutorial na tela: a equipe esquece o passo, abre aqui. O mesmo texto é o que a
          assistente do app responde no chat (lib/ajuda-encomendas.ts). */}
      <details className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
        <summary className="cursor-pointer text-sm font-semibold text-[#1B6CA8]">
          Como funciona a encomenda (clique para abrir)
        </summary>
        <pre className="mt-3 whitespace-pre-wrap font-sans text-sm leading-relaxed text-gray-700">{TUTORIAL_ENCOMENDAS}</pre>
      </details>

      {/* Filtro por status */}
      <div className="flex flex-wrap gap-2">
        <a href="/painel/estoque/encomendas"
          className={`rounded-lg px-3 py-1.5 text-sm font-semibold transition ${(status ?? 'todas') === 'todas' ? 'bg-[#1B6CA8] text-white' : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'}`}>
          Em andamento ({vivas.filter((e) => e.status !== 'cancelada').length})
        </a>
        {FILTROS.map((k) => (
          <a key={k} href={`/painel/estoque/encomendas?status=${k}`}
            className={`rounded-lg px-3 py-1.5 text-sm font-semibold transition ${status === k ? 'bg-[#1B6CA8] text-white' : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'}`}>
            {STATUS_LABEL[k]} ({contagem[k] ?? 0})
          </a>
        ))}
      </div>

      {filtradas.length === 0 ? (
        <p className="py-12 text-center text-sm text-gray-400">Nenhuma encomenda aqui. 🎉</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-sm">
          <table className="min-w-full divide-y divide-gray-100">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-gray-500">Cliente</th>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-gray-500">Item</th>
                <th className="px-4 py-3 text-center text-xs font-semibold uppercase text-gray-500">Qtd</th>
                <th className="px-4 py-3 text-right text-xs font-semibold uppercase text-gray-500">Venda</th>
                <th className="px-4 py-3 text-right text-xs font-semibold uppercase text-gray-500">Sinal</th>
                <th className="px-4 py-3 text-center text-xs font-semibold uppercase text-gray-500">Status</th>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-gray-500">Chegou</th>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-gray-500">Entregue</th>
                <th className="px-4 py-3 text-right text-xs font-semibold uppercase text-gray-500">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {filtradas.map((e) => {
                const resta = diasParaArquivar(e, hoje)
                return (
                  <tr key={e.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 text-sm font-medium text-gray-800">{e.pessoa_nome}</td>
                    <td className="px-4 py-3 text-sm text-gray-700">
                      {e.item_nome}
                      {e.temporario && <span className="ml-1.5 rounded bg-orange-50 px-1.5 py-0.5 text-[10px] font-semibold text-orange-600">sem cadastro</span>}
                      {e.motivo_cancelamento && e.status === 'cancelada' && (
                        <span className="block text-[11px] text-gray-400">Motivo: {e.motivo_cancelamento}{e.cliente_avisado_em ? ' · cliente avisado' : ' · cliente NÃO avisado'}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center text-sm text-gray-600">{e.quantidade}</td>
                    <td className="px-4 py-3 text-right text-sm font-semibold text-gray-900 tabular-nums">{e.valor_venda ? formatBRL(e.valor_venda) : '—'}</td>
                    <td className="px-4 py-3 text-right text-sm text-gray-600 tabular-nums">{e.sinal > 0 ? formatBRL(e.sinal) : '—'}</td>
                    <td className="px-4 py-3 text-center">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS_CLS[e.status] ?? 'bg-gray-100 text-gray-500'}`}>
                        {STATUS_LABEL[e.status] ?? e.status}
                      </span>
                      {(e.status === 'entregue' || e.status === 'aprovada') && resta !== null && resta > 0 && (
                        <span className="block text-[10px] text-gray-400">sai em {resta} dia{resta === 1 ? '' : 's'}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-500">{e.chegou_em ? formatDate(e.chegou_em) : '—'}</td>
                    <td className="px-4 py-3 text-sm text-gray-500">{e.entregue_em ? formatDate(e.entregue_em) : '—'}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        {e.status === 'aprovada' && <BotaoEntregue id={e.id} />}
                        {['aberta', 'comprada', 'aprovada'].includes(e.status) && (
                          <BotaoCancelar id={e.id} cliente={e.pessoa_nome} item={e.item_nome} sinal={e.sinal} />
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
