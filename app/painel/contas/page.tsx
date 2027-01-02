import { createServiceClient, permissoesEfetivas, requireAuth } from '@/lib/supabase/server'
import { temPermissao } from '@/lib/permissoes'
import { calcularSaldosContas } from '@/lib/saldos-contas'
import { FinanceiroTabs } from '../financeiro/FinanceiroTabs'
import { SangriaButton } from '../financeiro/SangriaButton'
import { IconBank, IconWallet } from '@/components/icons'
import { hojeSP } from '@/lib/utils'
import { BotaoExcluir } from '@/components/ui/botao-excluir'
import { criarConta, editarConta, deletarConta, criarTransferencia, deletarTransferencia, salvarPixDoDia } from './actions'
import { lerPixDoDia, opcoesPixDoDia } from '@/lib/pix-do-dia-bot'
import { SubmitButton } from '@/components/SubmitButton'
import { Dica } from '@/components/Dica'
import { formatBRL, formatDate } from '@/lib/utils'
import Link from 'next/link'
import { CampoDinheiro } from '@/components/CampoDinheiro'

type Conta = { id: string; nome: string; tipo: string; ativa: boolean; saldo_inicial?: number | null; loja_id?: string | null; chave_pix?: string | null; titular?: string | null; banco?: string | null; agencia?: string | null; numero_conta?: string | null }
type Transf = { id: string; conta_origem_id: string; conta_destino_id: string; valor: number; data: string; observacao: string | null }

// Leitura tolerante — não quebra se a migration 2026-07-31 ainda não rodou.
async function lerTransferencias(supabase: Awaited<ReturnType<typeof createServiceClient>>): Promise<Transf[]> {
  try {
    const { data } = await supabase.from('transferencias').select('id, conta_origem_id, conta_destino_id, valor, data, observacao').order('data', { ascending: false }).limit(50)
    return (data ?? []) as Transf[]
  } catch { return [] }
}

export default async function ContasPage({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string; editar?: string; aba?: string; okPix?: string; erroPix?: string; arquivadas?: string }>
}) {
  const { erro, editar, aba: abaParam, okPix, erroPix, arquivadas } = await searchParams
  const mostrarArquivadas = arquivadas === '1'
  const aba: 'saldos' | 'contas' = (editar || abaParam === 'contas') ? 'contas' : 'saldos'
  const supabase = await createServiceClient()
  // leitura tolerante: se a migration do loja_id ainda não rodou, cai no select sem ela
  let contas: Conta[] = []
  try {
    const { data, error } = await supabase.from('contas').select('id, nome, tipo, ativa, saldo_inicial, loja_id, chave_pix, titular, banco, agencia, numero_conta').order('created_at')
    if (error) throw error
    contas = (data ?? []) as Conta[]
  } catch {
    const { data } = await supabase.from('contas').select('id, nome, tipo, ativa, saldo_inicial, chave_pix, titular, banco, agencia, numero_conta').order('created_at')
    contas = (data ?? []) as Conta[]
  }
  // Lojas, transferências e saldos não dependem um do outro — vão juntos (era
  // uma fila de 3 idas ao banco; agora é 1 rodada).
  const [{ data: lojas }, transferencias, saldos] = await Promise.all([
    supabase.from('lojas').select('id, nome').order('nome'),
    lerTransferencias(supabase),
    calcularSaldosContas(supabase, contas),
  ])
  // PIX do dia do bot: opções (contas da loja + fornecedores com chave) e a escolha atual.
  const idsLojas = (lojas ?? []).map((l) => l.id)
  const [opcoesPix, pixDoDia] = await Promise.all([
    opcoesPixDoDia(supabase, idsLojas),
    lerPixDoDia(supabase, idsLojas),
  ])
  // Quem pode trocar a chave que o bot manda ao cliente: permissão própria `pix_do_dia`
  // (master sempre pode). Sem ela o cartão nem aparece — e a action também recusa.
  const efetivas = await permissoesEfetivas((await requireAuth()).id).catch(() => ({ permissoes: [] as string[], isMaster: false }))
  const podeTrocarPix = temPermissao(efetivas.permissoes ?? [], 'pix_do_dia', efetivas.isMaster)
  // Trocar a chave PIX da conta é permissão própria (`chave_pix`): o campo nem aparece
  // para quem não tem — e a action também recusa.
  const podeChavePix = temPermissao(efetivas.permissoes ?? [], 'chave_pix', efetivas.isMaster)
  const nomeLoja = (id?: string | null) => (lojas ?? []).find((l) => l.id === id)?.nome ?? null
  const editando = editar ? contas.find((c) => c.id === editar) : undefined
  const arquivadasN = contas.filter((c) => !c.ativa).length
  const contasTabela = mostrarArquivadas ? contas : contas.filter((c) => c.ativa)
  const saldoTotal = contas.filter((c) => c.ativa).reduce((s, c) => s + (saldos[c.id] ?? 0), 0)
  const contasAtivas = contas.filter((c) => c.ativa)
  const caixaTotal = contasAtivas.filter((c) => c.tipo === 'caixa').reduce((s, c) => s + (saldos[c.id] ?? 0), 0)
  const bancoTotal = contasAtivas.filter((c) => c.tipo === 'banco').reduce((s, c) => s + (saldos[c.id] ?? 0), 0)
  const nomeConta = (id: string) => contas.find((c) => c.id === id)?.nome ?? '—'
  const hoje = hojeSP()

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <IconBank className="h-6 w-6 shrink-0 text-[#1B6CA8]" />
        <h2 className="text-2xl font-bold text-gray-900">Contas</h2>
        <Dica texto="Onde o dinheiro fica de verdade: Caixa (gaveta) e contas de banco. O saldo de cada uma é calculado sozinho: saldo inicial + vendas que caem nela + lançamentos pagos + transferências." />
      </div>

      <FinanceiroTabs active={aba} />
      {erro && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{erro}</div>}

      {aba === 'saldos' ? (<>
      {/* Herói: saldo total consolidado (número-chave da tela) */}
      <div className="relative overflow-hidden rounded-2xl bg-[#1B6CA8] p-6 text-white shadow-sm">
        <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-white/5" />
        <div className="pointer-events-none absolute -right-24 top-16 h-48 w-48 rounded-full bg-white/5" />
        <p className="relative text-xs font-semibold uppercase tracking-[0.12em] text-white/70">Saldo total · {contasAtivas.length} conta{contasAtivas.length === 1 ? '' : 's'} ativa{contasAtivas.length === 1 ? '' : 's'}</p>
        <p className={`relative mt-2.5 text-[38px] font-extrabold leading-none tabular-nums ${saldoTotal < 0 ? 'text-rose-200' : ''}`}>{formatBRL(saldoTotal)}</p>
        <div className="relative mt-4 flex flex-wrap gap-x-7 gap-y-2 text-sm text-white/80">
          <span className="inline-flex items-center gap-1.5"><IconWallet className="h-4 w-4 text-white/70" /> Caixa <b className="font-bold text-white tabular-nums">{formatBRL(caixaTotal)}</b></span>
          <span className="inline-flex items-center gap-1.5"><IconBank className="h-4 w-4 text-white/70" /> Banco <b className="font-bold text-white tabular-nums">{formatBRL(bancoTotal)}</b></span>
        </div>
      </div>

      {/* PIX do dia do bot do WhatsApp: uma escolha por loja. Só aparece para quem tem
          a permissão `pix_do_dia` (master e quem o dono liberar). */}
      {podeTrocarPix && (
      <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold text-gray-700">PIX do dia — é esta chave que o bot manda no WhatsApp</h3>
          <Dica texto="O bot de cada loja manda para o cliente a chave escolhida aqui. Troque quantas vezes precisar no dia (folha, fornecedor, conta da loja). Vale em até 10 segundos. É uma escolha só por loja: se outra pessoa trocar enquanto esta tela estiver aberta, o salvar é recusado e pede para recarregar." />
        </div>
        {okPix && <div className="mt-3 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-700">PIX do dia salvo.</div>}
        {erroPix && <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{erroPix}</div>}
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          {(lojas ?? []).map((l) => {
            const atual = pixDoDia[l.id]
            const opcoes = opcoesPix[l.id] ?? []
            return (
              <form key={l.id} action={salvarPixDoDia} className="space-y-2 rounded-xl border border-gray-200 p-4">
                <input type="hidden" name="loja_id" value={l.id} />
                {/* Versão que esta tela está vendo: se outra pessoa trocar enquanto
                    ela está aberta, o salvar é recusado em vez de desfazer a troca. */}
                <input type="hidden" name="versao" value={atual?.atualizado_em ?? ''} />
                <p className="text-sm font-bold text-gray-800">{l.nome}</p>
                <p className="text-[11px] leading-snug text-gray-500">
                  {atual
                    ? <>Valendo agora: <b className="text-gray-700">{atual.chave}</b>{atual.titular ? ` · ${atual.titular}` : ''}</>
                    : 'Nada escolhido: o bot manda a chave da conta da loja.'}
                </p>
                {atual?.atualizado_em && (
                  <p className="text-[11px] text-gray-400">
                    Trocado por {atual.atualizado_por ?? '—'} em {new Date(atual.atualizado_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                  </p>
                )}
                <select name="opcao_id" defaultValue={atual?.opcao_id ?? ''} className="field">
                  <option value="">— conta da loja (padrão) —</option>
                  {opcoes.map((o) => <option key={o.id} value={o.id}>{o.rotulo}</option>)}
                </select>
                {opcoes.length === 0 && (
                  <p className="text-[11px] text-amber-700">Nenhuma conta desta loja tem chave PIX e nenhum fornecedor tem chave cadastrada. Cadastre a chave para poder escolher.</p>
                )}
                <SubmitButton pendingText="Salvando..." className="rounded-xl bg-[#1B6CA8] px-4 py-2 text-sm font-semibold text-white hover:bg-[#155a8a] disabled:opacity-60 transition">
                  Salvar PIX do dia
                </SubmitButton>
              </form>
            )
          })}
        </div>
      </div>
      )}

      {/* cards de saldo por conta */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {contasAtivas.map((c) => (
          <div key={c.id} className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-medium text-gray-600">{c.tipo === 'caixa' ? '💵' : '🏦'} {c.nome}</p>
              {nomeLoja(c.loja_id) && <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-blue-600">{nomeLoja(c.loja_id)}</span>}
            </div>
            <p className={`mt-2 text-2xl font-bold tabular-nums ${(saldos[c.id] ?? 0) < 0 ? 'text-red-600' : 'text-gray-900'}`}>{formatBRL(saldos[c.id] ?? 0)}</p>
            {c.chave_pix && (
              <p className="mt-1.5 text-[11px] leading-snug text-gray-400">Pix {c.chave_pix}{c.titular ? ` · ${c.titular}` : ''}</p>
            )}
          </div>
        ))}
      </div>

      {/* ações rápidas do caixa */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-gray-200 bg-white p-3 shadow-sm">
        <span className="mr-auto text-sm text-gray-500">Ações rápidas:</span>
        <Link href="/painel/financeiro/novo?tipo=receber" className="rounded-lg bg-green-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-green-700 transition">+ Entrada</Link>
        <SangriaButton contas={contasAtivas.map((c) => ({ id: c.id, nome: c.nome, tipo: c.tipo }))} />
        <Link href="/painel/contas?aba=contas" className="rounded-lg border border-gray-200 px-3.5 py-2 text-sm font-semibold text-gray-600 hover:bg-gray-50 transition">⇄ Transferir</Link>
        <Link href="/painel/contas?aba=contas" className="rounded-lg bg-[#1B6CA8] px-3.5 py-2 text-sm font-semibold text-white hover:bg-[#155a8a] transition">+ Nova conta</Link>
      </div>
      </>) : (<>

      <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
        <h3 className="mb-4 text-sm font-semibold text-gray-700">{editando ? `Editando: ${editando.nome}` : 'Nova Conta'}</h3>
        <form action={editando ? editarConta.bind(null, editando.id) : criarConta} className="flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-48">
            <label className="mb-1.5 block text-xs font-medium text-gray-600">Nome *</label>
            <input name="nome" required defaultValue={editando?.nome ?? ''} className="field" placeholder="Ex: Caixa, Nubank, Itaú Loja" />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-gray-600">Tipo *</label>
            <select name="tipo" defaultValue={editando?.tipo ?? 'banco'} className="field">
              <option value="caixa">Caixa (dinheiro em mãos)</option>
              <option value="banco">Banco</option>
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-gray-600">Loja (empresa)</label>
            <select name="loja_id" defaultValue={editando?.loja_id ?? ''} className="field">
              <option value="">— Geral —</option>
              {(lojas ?? []).map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}
            </select>
          </div>
          <div className="w-40">
            <label className="mb-1.5 block text-xs font-medium text-gray-600">Saldo inicial (R$)</label>
            <CampoDinheiro name="saldo_inicial" defaultValue={Number(editando?.saldo_inicial ?? 0)} />
          </div>
          {/* Pix da conta: sai na cobrança de fiado pelo WhatsApp. Fica aqui, e
              não em Configurações, porque conta já é por loja — cliente de
              Teresópolis recebe a chave de Teresópolis sem ninguém escolher.
              Trocar a chave exige a permissão própria `chave_pix` (dono e gerente):
              sem ela os campos nem aparecem e a chave atual fica intocada. */}
          {podeChavePix ? (
            <>
              <input type="hidden" name="chave_tocada" value="1" />
              <div className="flex-1 min-w-48">
                <label className="mb-1.5 block text-xs font-medium text-gray-600">Chave Pix</label>
                <input name="chave_pix" defaultValue={editando?.chave_pix ?? ''} className="field" placeholder="CPF/CNPJ, telefone, e-mail ou aleatória" />
              </div>
              <div className="flex-1 min-w-48">
                <label className="mb-1.5 block text-xs font-medium text-gray-600">Titular do Pix</label>
                <input name="titular" defaultValue={editando?.titular ?? ''} className="field" placeholder="Nome que o cliente vê ao pagar" />
              </div>
            </>
          ) : editando ? (
            <div className="flex-1 min-w-48">
              <p className="mb-1.5 text-xs font-medium text-gray-600">Chave Pix</p>
              <p className="text-sm text-gray-500">
                {editando.chave_pix ?? '—'}{editando.titular ? ` · ${editando.titular}` : ''}
              </p>
              <p className="mt-0.5 text-[11px] text-gray-400">Só o dono ou a gerente troca esta chave.</p>
            </div>
          ) : null}
          {/* Dados bancários: é o que amarra o saldo do app ao extrato do banco. */}
          <div className="flex-1 min-w-52">
            <label className="mb-1.5 block text-xs font-medium text-gray-600">Banco</label>
            <input name="banco" defaultValue={editando?.banco ?? ''} className="field" placeholder="Ex.: 290 - PagSeguro" />
          </div>
          <div className="w-28">
            <label className="mb-1.5 block text-xs font-medium text-gray-600">Agência</label>
            <input name="agencia" defaultValue={editando?.agencia ?? ''} className="field" placeholder="0001" />
          </div>
          <div className="w-40">
            <label className="mb-1.5 block text-xs font-medium text-gray-600">Conta</label>
            <input name="numero_conta" defaultValue={editando?.numero_conta ?? ''} className="field" placeholder="74488464-4" />
          </div>
          {editando && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-gray-600">Status</label>
              <select name="ativa" defaultValue={String(editando.ativa)} className="field">
                <option value="true">Ativa</option>
                <option value="false">Inativa</option>
              </select>
            </div>
          )}
          <SubmitButton pendingText={editando ? 'Salvando...' : 'Adicionando...'} className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 transition">
            {editando ? 'Salvar' : 'Adicionar'}
          </SubmitButton>
          {editando && (
            <Link href="/painel/contas" className="rounded-xl border border-gray-200 px-5 py-2.5 text-sm font-medium text-gray-600 hover:bg-gray-50 transition">Cancelar</Link>
          )}
        </form>
      </div>

      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-gray-700">
          {mostrarArquivadas ? 'Todas as contas' : 'Contas em uso'}
        </h3>
        {/* Arquivada é histórico: fica fora da lista para não confundir quem escolhe
            conta no dia a dia. Um clique mostra. */}
        {arquivadasN > 0 && (
          <Link
            href={mostrarArquivadas ? '/painel/contas?aba=contas' : '/painel/contas?aba=contas&arquivadas=1'}
            className="text-xs font-medium text-gray-500 hover:text-[#1B6CA8] underline decoration-dotted"
          >
            {mostrarArquivadas ? 'Esconder arquivadas' : `Mostrar arquivadas (${arquivadasN})`}
          </Link>
        )}
      </div>

      <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white shadow-sm">
        <table className="min-w-full divide-y divide-gray-100">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Conta</th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Tipo</th>
              <th className="px-4 py-3 text-right text-xs font-semibold text-gray-500 uppercase">Saldo atual</th>
              <th className="px-4 py-3 text-center text-xs font-semibold text-gray-500 uppercase">Status</th>
              <th className="px-4 py-3 text-center text-xs font-semibold text-gray-500 uppercase">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {contasTabela.length === 0 ? (
              <tr><td colSpan={5} className="px-4 py-10 text-center text-sm text-gray-400">Nenhuma conta.</td></tr>
            ) : contasTabela.map((c) => (
              <tr key={c.id} className={`hover:bg-blue-50/60 transition ${c.ativa ? '' : 'opacity-60'}`}>
                <td className="px-4 py-3 text-sm font-medium text-gray-800">
                  {c.tipo === 'caixa' ? '💵' : '🏦'} {c.nome}
                  {nomeLoja(c.loja_id) && <span className="ml-2 text-xs font-normal text-gray-400">· {nomeLoja(c.loja_id)}</span>}
                  {c.chave_pix && <div className="text-[11px] font-normal text-gray-400">Pix {c.chave_pix}{c.titular ? ` · ${c.titular}` : ''}</div>}
                  {(c.banco || c.numero_conta) && (
                    <div className="text-[11px] font-normal text-gray-400">
                      {c.banco ?? 'Banco'}{c.agencia ? ` · ag. ${c.agencia}` : ''}{c.numero_conta ? ` · conta ${c.numero_conta}` : ''}
                    </div>
                  )}
                </td>
                <td className="px-4 py-3 text-sm text-gray-500">{c.tipo === 'caixa' ? 'Caixa' : c.tipo === 'cofre' ? 'Cofre' : 'Banco'}</td>
                <td className={`px-4 py-3 text-right text-sm font-bold tabular-nums ${(saldos[c.id] ?? 0) >= 0 ? 'text-gray-900' : 'text-red-600'}`}>{formatBRL(saldos[c.id] ?? 0)}</td>
                <td className="px-4 py-3 text-center">
                  <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${c.ativa ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                    {c.ativa ? 'Ativa' : 'Inativa'}
                  </span>
                </td>
                <td className="px-4 py-3 text-center">
                  <div className="flex items-center justify-center gap-2">
                    <Link href={`/painel/contas?editar=${c.id}`} className="rounded-lg px-2.5 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50 transition">Editar</Link>
                    <BotaoExcluir action={deletarConta.bind(null, c.id)} mensagem="Excluir esta conta?" />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Transferência entre contas */}
      <div className="flex items-center gap-2 pt-2">
        <h2 className="text-xl font-bold text-gray-900">Transferências</h2>
        <Dica texto="Mover dinheiro de uma conta pra outra (ex: do Caixa da Loja pro Nubank, ou entre lojas). Fica registrado o histórico." />
      </div>

      <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
        <h3 className="mb-4 text-sm font-semibold text-gray-700">Nova transferência</h3>
        <form action={criarTransferencia} className="flex flex-wrap items-end gap-3">
          <div className="min-w-44">
            <label className="mb-1.5 block text-xs font-medium text-gray-600">De (origem) *</label>
            <select name="conta_origem_id" required className="field">
              <option value="">—</option>
              {contasAtivas.map((c) => <option key={c.id} value={c.id}>{c.tipo === 'caixa' ? '💵' : '🏦'} {c.nome}</option>)}
            </select>
          </div>
          <div className="min-w-44">
            <label className="mb-1.5 block text-xs font-medium text-gray-600">Para (destino) *</label>
            <select name="conta_destino_id" required className="field">
              <option value="">—</option>
              {contasAtivas.map((c) => <option key={c.id} value={c.id}>{c.tipo === 'caixa' ? '💵' : '🏦'} {c.nome}</option>)}
            </select>
          </div>
          <div className="w-32">
            <label className="mb-1.5 block text-xs font-medium text-gray-600">Valor (R$) *</label>
            <CampoDinheiro name="valor" required />
          </div>
          <div className="w-40">
            <label className="mb-1.5 block text-xs font-medium text-gray-600">Data</label>
            <input name="data" type="date" defaultValue={hoje} className="field" />
          </div>
          <div className="flex-1 min-w-40">
            <label className="mb-1.5 block text-xs font-medium text-gray-600">Observação</label>
            <input name="observacao" className="field" placeholder="Opcional" />
          </div>
          <SubmitButton pendingText="Transferindo..." className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 transition">
            Transferir
          </SubmitButton>
        </form>
      </div>

      <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white shadow-sm">
        <table className="min-w-full divide-y divide-gray-100">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Data</th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase">De</th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Para</th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Observação</th>
              <th className="px-4 py-3 text-right text-xs font-semibold text-gray-500 uppercase">Valor</th>
              <th className="px-4 py-3 text-center text-xs font-semibold text-gray-500 uppercase"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {transferencias.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-10 text-center text-sm text-gray-400">Nenhuma transferência ainda.</td></tr>
            ) : transferencias.map((t) => (
              <tr key={t.id} className="hover:bg-blue-50/60 transition">
                <td className="px-4 py-3 text-sm text-gray-600">{formatDate(t.data)}</td>
                <td className="px-4 py-3 text-sm text-gray-700">{nomeConta(t.conta_origem_id)}</td>
                <td className="px-4 py-3 text-sm text-gray-700">{nomeConta(t.conta_destino_id)} <span className="text-gray-300">←</span></td>
                <td className="px-4 py-3 text-sm text-gray-500">{t.observacao || '—'}</td>
                <td className="px-4 py-3 text-right text-sm font-semibold text-gray-900">{formatBRL(t.valor)}</td>
                <td className="px-4 py-3 text-center"><BotaoExcluir action={deletarTransferencia.bind(null, t.id)} mensagem="Excluir esta transferência?" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      </>)}
    </div>
  )
}
