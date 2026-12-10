import { createServiceClient, fetchAll } from '@/lib/supabase/server'
import { formatBRL } from '@/lib/utils'
import { depositosDaLojaAtiva } from '@/lib/lojas-usuario'
import { TrocasClient } from './TrocasClient'
import { Tutorial } from './Tutorial'

// TROCAS COM FORNECEDOR — garantia do balcão até a peça voltar ao estoque.
// A fila vive em `trocas` (migration 2026-11-03). Se a migration ainda não
// rodou, a tela avisa em vez de quebrar.
//
// force-dynamic: a lista tem que refletir o que foi gravado no instante anterior
// (o dono lançou troca e a linha não aparecia — cache de rota servindo HTML velho).
export const dynamic = 'force-dynamic'

export type TrocaLinha = {
  id: string
  produto_nome: string | null
  produto_id: string
  quantidade: number
  custo: number
  loja: string | null
  fornecedor_id: string | null
  fornecedor_nome: string | null
  pessoa_nome: string | null
  motivo: string | null
  status: string
  data_saida: string
  data_envio: string | null
  data_retorno: string | null
  produto_retorno_nome: string | null
  custo_retorno: number | null
  perda: number | null
  observacao: string | null
  /** crédito que o fornecedor deu na dívida (abatimento não é perda) */
  valor_abatido: number | null
  dias: number
}

export default async function TrocasPage({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  const { erro } = await searchParams
  const supabase = await createServiceClient()

  const { data: deps } = await supabase.from('depositos').select('id, nome, loja_id')
  // Só depósito da loja ATIVA: troca baixa peça do estoque de quem está logado.
  const depositosAtiva = new Set(await depositosDaLojaAtiva().catch(() => [] as string[]))
  const { data: lojas } = await supabase.from('lojas').select('id, nome')
  const nomeLoja = new Map((lojas ?? []).map((l) => [l.id, l.nome as string]))

  let linhas: TrocaLinha[] = []
  // fetchAll engole erro (devolve vazio), então a tabela ausente tem que ser
  // testada direto — senão a tela mostra "nenhuma troca" em vez de avisar.
  const { error: erroTabela } = await supabase.from('trocas').select('id').limit(1)
  const migracaoFaltando = !!erroTabela && /does not exist|Could not find the table/i.test(erroTabela.message)
  // Migration 2026-11-04 (abatimento) pode não ter rodado: nesse caso a tela
  // continua funcionando, só sem as colunas de abatimento.
  const { error: erroAbatimento } = await supabase.from('trocas').select('id, valor_abatido').limit(1)
  const temAbatimento = !erroAbatimento
  if (!migracaoFaltando) {
    // select('*') de propósito: a coluna valor_abatido pode não existir ainda
    // (migration 2026-11-04) e a tela tem que continuar abrindo.
    const brutos = await fetchAll<{
      id: string; produto_id: string; produto_nome: string | null; quantidade: number | null; custo: number | null
      loja_id: string | null; deposito_saida_id: string | null; fornecedor_id: string | null; fornecedor_nome: string | null
      pessoa_nome: string | null; motivo: string | null; status: string; data_saida: string
      data_envio: string | null; data_retorno: string | null; produto_retorno_nome: string | null
      custo_retorno: number | null; perda: number | null; observacao: string | null
      valor_abatido?: number | null
    }>((from, to) => supabase.from('trocas')
      .select('*')
      .order('data_saida', { ascending: false }).range(from, to))

    const agora = Date.now()
    linhas = brutos.map((t) => ({
      id: t.id,
      produto_id: t.produto_id,
      produto_nome: t.produto_nome,
      quantidade: Number(t.quantidade ?? 1),
      custo: Number(t.custo ?? 0),
      loja: t.loja_id ? (nomeLoja.get(t.loja_id) ?? null) : null,
      fornecedor_id: t.fornecedor_id,
      fornecedor_nome: t.fornecedor_nome,
      pessoa_nome: t.pessoa_nome,
      motivo: t.motivo,
      status: t.status,
      data_saida: t.data_saida,
      data_envio: t.data_envio,
      data_retorno: t.data_retorno,
      produto_retorno_nome: t.produto_retorno_nome,
      custo_retorno: t.custo_retorno == null ? null : Number(t.custo_retorno),
      perda: t.perda == null ? null : Number(t.perda),
      observacao: t.observacao,
      valor_abatido: t.valor_abatido == null ? null : Number(t.valor_abatido),
      dias: Math.max(0, Math.floor((agora - new Date(t.data_saida).getTime()) / 86400000)),
    }))
  }

  // fornecedores para o seletor da classificação
  const fornecedores = await fetchAll<{ id: string; nome: string }>((from, to) =>
    supabase.from('pessoas').select('id, nome').in('tipo', ['fornecedor', 'ambos']).eq('ativo', true).order('nome').range(from, to))

  // dívida pendente por fornecedor — o abatimento desconta daqui, e a tela mostra
  // quanto existe antes de abater (evita abater mais do que se deve).
  const pendentes = await fetchAll<{ pessoa_nome: string | null; valor: number | null; valor_pago: number | null }>((from, to) =>
    supabase.from('lancamentos').select('pessoa_nome, valor, valor_pago').eq('tipo', 'pagar').eq('status', 'pendente').range(from, to))
  const dividaMap: Record<string, number> = {}
  for (const p of pendentes) {
    if (!p.pessoa_nome) continue
    dividaMap[p.pessoa_nome] = Math.round(((dividaMap[p.pessoa_nome] ?? 0) + Number(p.valor ?? 0) - Number(p.valor_pago ?? 0)) * 100) / 100
  }
  const dividas = Object.entries(dividaMap).map(([fornecedor, valor]) => ({ fornecedor, valor }))

  const emGarantia = linhas.filter((l) => l.status === 'aberta' || l.status === 'enviada')
  const custoEmGarantia = emGarantia.reduce((s, l) => s + l.custo * l.quantidade, 0)
  const totalPerdas = linhas.reduce((s, l) => s + (l.perda ?? 0), 0)
  const totalAbatido = linhas.reduce((s, l) => s + (l.valor_abatido ?? 0), 0)

  // Painel "onde está o meu dinheiro": quanto cada fornecedor segura e há quantos
  // dias a peça mais antiga dele está fora. É a fila de cobrança.
  //
  // Agrupa pelo ID do cadastro, não pelo nome gravado na troca: `fornecedor_nome`
  // é texto copiado no dia da classificação e continua velho depois que o cadastro
  // é renomeado — agrupando por texto, o mesmo fornecedor vira duas linhas.
  const nomeAtual = new Map(fornecedores.map((f) => [f.id, f.nome]))
  const porFornecedor = new Map<string, { nome: string; pecas: number; valor: number; dias: number }>()
  for (const l of emGarantia) {
    const chave = l.fornecedor_id ?? '__sem_fornecedor__'
    const atual = porFornecedor.get(chave) ?? {
      nome: l.fornecedor_id ? (nomeAtual.get(l.fornecedor_id) ?? l.fornecedor_nome ?? '(fornecedor fora do cadastro)') : '(sem fornecedor definido)',
      pecas: 0, valor: 0, dias: 0,
    }
    atual.pecas += l.quantidade
    atual.valor += l.custo * l.quantidade
    atual.dias = Math.max(atual.dias, l.dias)
    porFornecedor.set(chave, atual)
  }
  const resumoFornecedor = [...porFornecedor.entries()]
    .map(([id, g]) => ({ id, fornecedor: g.nome, pecas: g.pecas, valor: Math.round(g.valor * 100) / 100, dias: g.dias }))
    .sort((a, b) => b.valor - a.valor)
  const semFornecedor = emGarantia.filter((l) => !l.fornecedor_id)
  // Tolerância configurada (Configurações → Troca com fornecedor). A tela mostra o
  // número real para a atendente saber a partir de quanto vira perda.
  const { data: cfgTrocas } = await supabase.from('configuracoes').select('valor').eq('chave', 'trocas').maybeSingle()
  const tolerancia = Number((cfgTrocas?.valor as { tolerancia_diferenca?: number } | null)?.tolerancia_diferenca ?? 100)
  const resumo = {
    porFornecedor: resumoFornecedor,
    semFornecedorQtd: semFornecedor.reduce((s, l) => s + l.quantidade, 0),
    semFornecedorValor: Math.round(semFornecedor.reduce((s, l) => s + l.custo * l.quantidade, 0) * 100) / 100,
    antigas30: emGarantia.filter((l) => l.dias > 30).length,
    tolerancia: Number.isFinite(tolerancia) && tolerancia >= 0 ? tolerancia : 100,
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">Trocas com fornecedor</h2>
          <p className="text-sm text-gray-500">
            Peça com defeito sai do estoque, vai para o fornecedor e volta pelo check — tudo ligado ao balcão e ao financeiro
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <div className="rounded-xl border border-gray-200 bg-white px-4 py-2 shadow-sm">
            <p className="text-[11px] uppercase text-gray-500">Peças em garantia</p>
            <p className="text-lg font-bold tabular-nums text-[#1B6CA8]">{emGarantia.length}</p>
          </div>
          <div className="rounded-xl border border-gray-200 bg-white px-4 py-2 shadow-sm">
            <p className="text-[11px] uppercase text-gray-500">Custo fora do estoque</p>
            <p className="text-lg font-bold tabular-nums text-[#1B6CA8]">{formatBRL(custoEmGarantia)}</p>
          </div>
          <div className="rounded-xl border border-gray-200 bg-white px-4 py-2 shadow-sm">
            <p className="text-[11px] uppercase text-gray-500">Abatido em dívida</p>
            <p className="text-lg font-bold tabular-nums text-emerald-700">{formatBRL(totalAbatido)}</p>
          </div>
          <div className="rounded-xl border border-gray-200 bg-white px-4 py-2 shadow-sm">
            <p className="text-[11px] uppercase text-gray-500">Perda acumulada</p>
            <p className={`text-lg font-bold tabular-nums ${totalPerdas > 0 ? 'text-rose-600' : 'text-gray-900'}`}>{formatBRL(totalPerdas)}</p>
          </div>
        </div>
      </div>

      {migracaoFaltando ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          A tabela de trocas ainda não existe no banco. Rode a migration
          <code className="mx-1 rounded bg-white px-1">supabase/migrations/2026-11-03-trocas-fornecedor.sql</code>
          no SQL Editor do Supabase para a aba começar a funcionar.
        </div>
      ) : (
        <>
          {!temAbatimento && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              O abatimento em nota ainda não está liberado: falta rodar
              <code className="mx-1 rounded bg-white px-1">supabase/migrations/2026-11-04-trocas-abatimento.sql</code>
              no SQL Editor do Supabase.
            </div>
          )}
          <Tutorial tolerancia={resumo.tolerancia} />
          <TrocasClient
            linhas={linhas}
            fornecedores={fornecedores}
            depositos={(deps ?? [])
              .filter((d) => !depositosAtiva.size || depositosAtiva.has(d.id as string))
              .map((d) => ({ id: d.id as string, nome: d.nome as string }))}
            lojas={(lojas ?? []).map((l) => ({ id: l.id as string, nome: l.nome as string }))}
            dividas={dividas}
            temAbatimento={temAbatimento}
            erro={erro}
            resumo={resumo}
          />
        </>
      )}
    </div>
  )
}
