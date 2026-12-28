import { createServiceClient } from '@/lib/supabase/server'
import { lojasDoUsuario } from '@/lib/lojas-usuario'
import { hojeSP } from '@/lib/utils'
import { criarLancamento } from '../actions'
import { SubmitButton } from '@/components/SubmitButton'
import Link from 'next/link'
import { CampoDinheiro } from '@/components/CampoDinheiro'
import { ClienteFornecedorField } from '../ClienteFornecedorField'
import { SETORES, TODAS_SUBCATEGORIAS } from '@/lib/financeiro-setores'
import { CATEGORIAS_SO_RECEITA } from '@/lib/validacao-lancamento'

// Categoria de VENDA não é oferecida quando o formulário abre como conta a pagar:
// foi escolhendo "Vendas" na lista que um desconto de cliente virou despesa da loja
// (caso do WF CELL, outubro/2026). O servidor recusa de qualquer forma — aqui é só
// para a opção errada não ficar à vista.
const SO_ENTRADA = new Set(CATEGORIAS_SO_RECEITA.map((c) => c.toLowerCase()))

export default async function NovoLancamentoPage({
  searchParams,
}: {
  searchParams: Promise<{ tipo?: string; erro?: string; categoria?: string }>
}) {
  const params = await searchParams
  const supabase = await createServiceClient()
  const { data: formasRaw } = await supabase.from('formas_pagamento').select('id, nome').eq('ativo', true)
  const { data: contas } = await supabase.from('contas').select('id, nome, tipo').eq('ativa', true).order('nome')
  const { ativa, operaveis } = await lojasDoUsuario().catch(() => ({ ativa: null, operaveis: [] as { id: string; nome: string }[] }))
  const ORDEM_FORMAS = ['PIX', 'Dinheiro', 'Crédito Loja (Fiado)', 'Cartão de Débito', 'Cartão de Crédito']
  const formas = (formasRaw ?? []).slice().sort((a, b) => {
    const ia = ORDEM_FORMAS.indexOf(a.nome)
    const ib = ORDEM_FORMAS.indexOf(b.nome)
    return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib) || a.nome.localeCompare(b.nome)
  })
  const hoje = hojeSP()
  const ehContaAPagar = params.tipo === 'pagar'
  const setoresDoTipo = SETORES
    .filter((s) => !s.semCategoria && s.categorias.length > 0)
    .map((s) => ({ ...s, categorias: ehContaAPagar ? s.categorias.filter((c) => !SO_ENTRADA.has(c.toLowerCase())) : s.categorias }))
    .filter((s) => s.categorias.length > 0)

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/painel/financeiro" className="text-gray-400 hover:text-gray-600">
          <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
        </Link>
        <h2 className="text-2xl font-bold text-gray-900">Novo Lançamento</h2>
      </div>

      {params.erro && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{params.erro}</div>
      )}

      <form action={criarLancamento} className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm space-y-5">
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-sm font-medium text-gray-700">Descrição *</label>
            <input name="descricao" required className="field" placeholder="Ex: Compra de mercadoria, Venda à vista..." />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-gray-700">Tipo *</label>
            <select name="tipo" defaultValue={params.tipo ?? 'receber'} className="field">
              <option value="receber">A Receber</option>
              <option value="pagar">A Pagar</option>
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-gray-700">Loja *</label>
            <select name="loja_id" defaultValue={ativa?.id ?? ''} required className="field">
              {(operaveis.length > 0 ? operaveis : [{ id: '', nome: 'Sem loja' }]).map((l) => (
                <option key={l.id} value={l.id}>{l.nome}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-gray-700">Valor (R$) *</label>
            <CampoDinheiro name="valor" required />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-gray-700">Mês de referência</label>
            <input name="data_competencia" type="date" defaultValue={hoje} className="field" />
            <p className="mt-1 text-[11px] text-gray-400">O mês a que este gasto pertence. Normalmente é o mesmo do vencimento.</p>
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-gray-700">Data de vencimento *</label>
            <input name="data_vencimento" type="date" defaultValue={hoje} required className="field" />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-gray-700">Forma de Pagamento</label>
            <select name="forma_pagamento" className="field">
              <option value="">—</option>
              {(formas ?? []).map((f) => (
                <option key={f.id} value={f.nome}>{f.nome}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-gray-700">Cliente / Fornecedor</label>
            <ClienteFornecedorField />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-gray-700">Categoria</label>
            {/* Lista FECHADA (25/11/2026). Era campo livre com sugestão: dava para
                digitar qualquer coisa e a linha nascia sem classificação — foi assim
                que `FONE QUE VITÃO PEGOU NA LOJA` virou despesa de R$ 49,00. O
                servidor recusa categoria fora desta lista (lib/validacao-lancamento.ts). */}
            <select name="categoria" defaultValue={params.categoria ?? ''} className="field" required>
              <option value="">Escolha a categoria…</option>
              {setoresDoTipo.map((s) => (
                <optgroup key={s.chave} label={`${s.emoji} ${s.label}`}>
                  {s.categorias.map((c) => <option key={c} value={c}>{c}</option>)}
                </optgroup>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-gray-700">Subcategoria <span className="text-gray-400">(opcional)</span></label>
            <input name="subcategoria" list="subcategorias-list" className="field" placeholder="Ex: Peça, Atacado, Comissão…" />
            <datalist id="subcategorias-list">
              {TODAS_SUBCATEGORIAS.map((s) => <option key={s} value={s} />)}
            </datalist>
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-gray-700">Conta que recebe ou paga</label>
            <select name="conta_id" defaultValue="" className="field">
              <option value="">— Sem conta (PIX do cliente direto ao fornecedor) —</option>
              {(contas ?? []).map((c) => (
                <option key={c.id} value={c.id}>{c.tipo === 'caixa' ? '💵' : '🏦'} {c.nome}</option>
              ))}
            </select>
            {/* Sem conta é o caso do fornecedor pago com o PIX do cliente: o dinheiro
                nunca passou pelo banco, cofre ou gaveta. Deixar vazio faz o lançamento
                não mexer em saldo nenhum — escolher PagBank/Caixa aqui tiraria do
                saldo um dinheiro que nunca esteve lá. */}
            <p className="mt-1 text-[11px] text-gray-400">
              Só escolha conta quando o dinheiro passa por ela. Cliente pagando o fornecedor direto pelo PIX dele: deixe <b>Sem conta</b>.
            </p>
          </div>
          <label className="flex items-center gap-2 self-end pb-2.5 text-sm font-medium text-gray-700">
            <input type="checkbox" name="quitado" value="1" className="h-4 w-4 rounded" />
            Já está pago/recebido?
          </label>
        </div>
        <p className="text-[11px] text-gray-400">Marcando <b>Já está pago/recebido</b>, o valor entra no saldo da conta na hora. Conta a pagar ou fiado que ainda vai acontecer: deixe desmarcado.</p>

        {/* Confirmação de duplicidade: o servidor recusa pagamento igual (mesmo
            fornecedor, mesmo valor, mesmo dia) e pede esta caixinha. Sem ela, o mesmo
            lote lançado duas vezes em 26/12/2026 (H2O 854 e INOVA 32) entrou em dobro. */}
        <label className="flex items-start gap-2 text-sm text-gray-600">
          <input type="checkbox" name="confirmo_duplicado" value="1" className="mt-0.5 h-4 w-4 rounded" />
          <span>São dois pagamentos iguais de verdade, confirmo (se o app avisar que já existe um igual hoje)</span>
        </label>

        <div className="rounded-xl border border-gray-200 bg-gray-50 p-4">
          <p className="mb-2 text-sm font-semibold text-gray-700">Repetição</p>
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-sm text-gray-700"><input type="radio" name="repeticao" value="nao" defaultChecked className="h-4 w-4" /> Não repetir</label>
            <label className="flex items-center gap-2 text-sm text-gray-700"><input type="radio" name="repeticao" value="parcelar" className="h-4 w-4" /> Parcelar (divide o valor)</label>
            <label className="flex items-center gap-2 text-sm text-gray-700"><input type="radio" name="repeticao" value="mensal" className="h-4 w-4" /> Repetir todo mês (mesmo valor)</label>
            <div className="flex items-center gap-2">
              <label className="text-sm text-gray-600">Quantas vezes:</label>
              <input name="repeticoes" type="number" min="1" max="60" defaultValue="1" className="field w-20" />
            </div>
          </div>
          <p className="mt-2 text-[11px] text-gray-400">Ex: aluguel = &quot;todo mês&quot; 12×. Compra parcelada = &quot;parcelar&quot; 3×. Cada parcela vence no mês seguinte.</p>
        </div>

        <div className="flex gap-3 pt-2">
          <SubmitButton pendingText="Salvando..." className="rounded-xl bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 transition">
            Salvar Lançamento
          </SubmitButton>
          <Link href="/painel/financeiro" className="rounded-xl border border-gray-200 px-6 py-2.5 text-sm font-medium text-gray-600 hover:bg-gray-50 transition">
            Cancelar
          </Link>
        </div>
      </form>
    </div>
  )
}
