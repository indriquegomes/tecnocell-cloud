'use server'

import { createServiceClient, requirePermissao } from '@/lib/supabase/server'
import { retirarDoCaixa } from '@/lib/caixa'
import { contaDaForma } from '@/lib/conta-da-forma'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { formatBRL } from '@/lib/utils'

export async function emitirCredito(formData: FormData) {
  await requirePermissao('financeiro')
  const supabase = await createServiceClient()

  const pessoa_id = formData.get('pessoa_id') as string
  const loja_id = formData.get('loja_id') as string
  const valor = parseFloat(formData.get('valor') as string) || 0
  const descricao = (formData.get('descricao') as string).trim() || 'Crédito emitido'

  if (!pessoa_id) redirect(`/painel/vales-credito?erro=${encodeURIComponent('Selecione um cliente.')}`)
  if (!loja_id) redirect(`/painel/vales-credito?erro=${encodeURIComponent('Selecione a loja do crédito.')}`)
  if (valor <= 0) redirect(`/painel/vales-credito?erro=${encodeURIComponent('Valor deve ser maior que zero.')}`)

  const { data: pessoa } = await supabase
    .from('pessoas')
    .select('nome')
    .eq('id', pessoa_id)
    .maybeSingle()

  const { error } = await supabase.from('creditos_clientes').insert({
    pessoa_id,
    pessoa_nome: pessoa?.nome ?? 'Cliente',
    valor,
    tipo: 'credito',
    descricao,
    loja_id,
  })

  if (error) redirect(`/painel/vales-credito?erro=${encodeURIComponent(error.message)}`)
  revalidatePath('/painel/vales-credito')
  redirect('/painel/vales-credito?ok=1')
}

// BUSCA DE CLIENTE SOB DEMANDA (para o modal "Emitir crédito").
// Antes a tela mandava TODOS os clientes da base (2.053 nomes) só para o campo de
// busca sugerir. Agora a sugestão vem do banco pelo que foi digitado.
export async function buscarClientesParaCredito(
  accessToken: string,
  termo: string,
): Promise<{ id: string; nome: string }[]> {
  await requirePermissao('financeiro', accessToken)
  const t = (termo || '').trim()
  if (t.length < 2) return []
  const supabase = await createServiceClient()
  const { data } = await supabase
    .from('pessoas')
    .select('id, nome')
    .in('tipo', ['cliente', 'ambos'])
    .ilike('nome', '%' + t + '%')
    .order('nome')
    .limit(8)
  return ((data ?? []) as { id: string; nome: string | null }[])
    .filter((p) => !!p.nome)
    .map((p) => ({ id: p.id, nome: p.nome as string }))
}

export async function estornarCredito(id: string, formData?: FormData) {
  await requirePermissao('financeiro')
  const supabase = await createServiceClient()

  // O dinheiro do crédito estornado vai para o cliente AGORA ou fica para depois?
  // Sem essa resposta a conta a pagar que a RPC cria ficava pendente para sempre —
  // em outubro/2026 foram 6 lançamentos (786,00) acumulados sem ninguém dar baixa.
  // Escolher a origem = já entregou. Deixar em branco = ainda deve ao cliente.
  // CANCELAR = não há dinheiro a devolver (crédito errado, cliente desistiu do vale
  // ou o reembolso já foi pago fora do app): cancela o crédito sem abrir conta.
  //
  // PIX_PENDENTE = a loja VAI devolver em PIX, ainda não devolveu. A conta nasce com
  // forma PIX e o banco da loja (e continua pendente). Era o buraco: sem forma, a
  // conta não aparecia como dívida de banco, o robô do estorno não conseguia casar o
  // comprovante quando o PIX saía e ela ficava pendente para sempre.
  const origem = ((formData?.get('origem') as string | null) ?? '').trim()   // 'Dinheiro' | 'PIX' | 'PIX_PENDENTE' | 'CANCELAR' | ''
  const soCancelar = origem.toUpperCase() === 'CANCELAR'
  const pixPendente = origem.toUpperCase() === 'PIX_PENDENTE'
  const entregue = origem !== '' && !soCancelar && !pixPendente

  // TRAVA (22/11): se a devolução desse crédito JÁ teve o reembolso pago, estornar
  // cria uma conta a pagar que não existe — o cliente recebeu o dinheiro e o crédito
  // só precisa sair do saldo. Foi o que deixou R$ 530,00 de dívida fantasma no
  // RODRIGO PEREIRA (reembolso de 1.530,90 pago em 19/11 e duas linhas "a pagar"
  // abertas em 21/11) e a duplicata do LK CELL. A conferência é feita ANTES da RPC:
  // ou dá tudo certo, ou nada é escrito. Não vale para "só cancelar", que não abre
  // conta nenhuma.
  if (!soCancelar) {
    const { data: cred } = await supabase
      .from('creditos_clientes')
      .select('id, valor, pessoa_nome, devolucao_id')
      .eq('id', id)
      .maybeSingle()
    const c = cred as { valor: number | null; pessoa_nome: string | null; devolucao_id: string | null } | null
    if (c) {
      let pago: { descricao: string | null; data_pagamento: string | null; valor: number | null } | null = null
      if (c.devolucao_id) {
        const { data } = await supabase.from('lancamentos')
          .select('descricao, data_pagamento, valor')
          .eq('tipo', 'pagar').eq('status', 'pago').eq('devolucao_id', c.devolucao_id)
          .limit(1).maybeSingle()
        pago = data ?? null
      }
      if (!pago && c.pessoa_nome) {
        const { data } = await supabase.from('lancamentos')
          .select('descricao, data_pagamento, valor')
          .eq('tipo', 'pagar').eq('status', 'pago')
          .ilike('descricao', 'Devolução — %')
          .eq('pessoa_nome', c.pessoa_nome)
          .eq('valor', c.valor)
          .limit(1).maybeSingle()
        pago = data ?? null
      }
      if (pago) {
        const quando = (pago.data_pagamento ?? '').slice(8, 10) + '/' + (pago.data_pagamento ?? '').slice(5, 7)
        redirect(`/painel/vales-credito?erro=${encodeURIComponent(
          `O reembolso desta devolução já foi pago em ${quando} (${pago.descricao ?? 'Devolução'}). `
          + 'Estornar o crédito agora abriria uma conta a pagar que não existe. '
          + 'Se o dinheiro já voltou para o cliente, escolha "só cancelar (não devo nada)" e confirme.',
        )}`)
      }
    }
  }

  // Tudo numa RPC atômica (migration 2026-08-27): trava saldo negativo (mesmo
  // achado de DIEGO PALMA em 27/08 — dois créditos de R$45+R$100, R$45 já
  // gasto, estornar os dois inteiros deixou -R$45,00) + idempotência (índice
  // único em estorna_credito_id) + — se o crédito veio de uma DEVOLUÇÃO —
  // cria um lançamento 'pagar' pendente, porque estornar não pode fazer
  // dinheiro que saiu de uma devolução simplesmente sumir do sistema.
  //
  // `p_criar_conta: false` é o "só cancelar": o crédito sai do saldo e nenhuma
  // conta é aberta (nem despesa). Só manda o parâmetro quando é esse caso — sem a
  // migration aplicada a chamada de 1 argumento continua igual, então a tela não
  // quebra se o SQL ainda não foi colado.
  const { data, error } = soCancelar
    ? await supabase.rpc('estornar_credito_cliente', { p_credito_id: id, p_criar_conta: false })
    : await supabase.rpc('estornar_credito_cliente', { p_credito_id: id })
  if (error) {
    const m = error.message
    let msg = m
    if (m.startsWith('SALDO_INSUFICIENTE:')) {
      const [, s, v] = m.split(':')
      msg = `Não dá pra estornar: o cliente só tem ${formatBRL(Math.max(0, +s))} de saldo, e esse crédito valia ${formatBRL(+v)} — parte dele já foi usada. Estornar deixaria o saldo negativo.`
    } else if (error.code === '23505' || m.includes('creditos_clientes_estorno_unico')) {
      msg = 'Este crédito já foi estornado.'
    } else if (/could not find the function|p_criar_conta/i.test(m)) {
      // "só cancelar" depende da migration 2026-11-25-estorno-credito-sem-conta.sql.
      msg = 'O cancelamento sem devolver dinheiro ainda não está liberado no banco (falta colar o SQL da migration). Nada foi alterado — avise o dono.'
    }
    redirect(`/painel/vales-credito?erro=${encodeURIComponent(msg)}`)
  }

  // Dinheiro entregue ao cliente: a conta a pagar nasce QUITADA. Era o buraco —
  // o caixa entregava a cédula e o lançamento ficava pendente para sempre.
  const lancId = (data as { lancamento_id?: string | null } | null)?.lancamento_id ?? null
  let avisoGaveta = ''
  if (entregue && lancId) {
    const { data: lanc } = await supabase
      .from('lancamentos')
      .select('valor, historico_pagamentos, loja_id, descricao')
      .eq('id', lancId)
      .maybeSingle()
    const valor = Number(lanc?.valor ?? 0)
    const agora = new Date().toISOString()
    const hist = Array.isArray(lanc?.historico_pagamentos) ? (lanc!.historico_pagamentos as unknown[]) : []
    const lojaDoLanc = (lanc as { loja_id?: string | null } | null)?.loja_id ?? null
    // A conta da forma: sem ela o dinheiro que saiu do PagBank não descontava de
    // conta nenhuma e o banco ficava com o valor do cliente dentro. Dinheiro devolve
    // null de propósito — a cédula é registrada na gaveta logo abaixo.
    const contaId = await contaDaForma(supabase, origem, lojaDoLanc)
    const { error: erroBaixa } = await supabase.from('lancamentos').update({
      status: 'pago',
      valor_pago: valor,
      data_pagamento: agora,
      forma_pagamento: origem,
      ...(contaId ? { conta_id: contaId } : {}),
      historico_pagamentos: [...hist, { valor, forma: origem, data: agora }],
      updated_at: agora,
    }).eq('id', lancId)
    if (erroBaixa) redirect(`/painel/vales-credito?erro=${encodeURIComponent(erroBaixa.message)}`)

    // Dinheiro em espécie sai da GAVETA da loja (mesma regra da devolução).
    if (origem.toLowerCase().includes('dinheiro') && valor > 0) {
      const lojaId = (lanc as { loja_id?: string | null } | null)?.loja_id ?? null
      if (lojaId) {
        const r = await retirarDoCaixa(
          supabase, lojaId, valor,
          'Crédito estornado — dinheiro devolvido ao cliente', lancId, 'financeiro',
        )
        if (!r.ok) avisoGaveta = ` A conta foi baixada, mas a gaveta não: ${r.erro}`
      }
    }
  }

  // A conta que a RPC abriu precisa APONTAR para a devolução e para a cliente — é o
  // que faz a tela de Devoluções e o Financeiro contarem a mesma história. A RPC não
  // preenche esses dois campos; sem eles a conta vira órfã (não aparece na ficha do
  // cliente nem no histórico da devolução) e ficava pendente para sempre sem forma.
  if (lancId) {
    const { data: creditos } = await supabase
      .from('creditos_clientes')
      .select('pessoa_id, devolucao_id, loja_id')
      .eq('id', id)
      .maybeSingle()
    const cred = creditos as { pessoa_id?: string | null; devolucao_id?: string | null; loja_id?: string | null } | null
    const contaIdPix = pixPendente ? await contaDaForma(supabase, 'pix', cred?.loja_id ?? null) : null
    const { error: erroLigacao } = await supabase.from('lancamentos').update({
      ...(cred?.devolucao_id ? { devolucao_id: cred.devolucao_id } : {}),
      ...(cred?.pessoa_id ? { pessoa_id: cred.pessoa_id } : {}),
      ...(pixPendente ? { forma_pagamento: 'pix' } : {}),
      ...(contaIdPix ? { conta_id: contaIdPix } : {}),
      updated_at: new Date().toISOString(),
    }).eq('id', lancId)
    if (erroLigacao) redirect(`/painel/vales-credito?erro=${encodeURIComponent(erroLigacao.message)}`)
  }

  revalidatePath('/painel/vales-credito')
  revalidatePath('/painel/financeiro')   // a dívida nova (se houver) precisa aparecer lá
  revalidatePath('/painel/devolucoes')   // e a devolução passa a mostrar o reembolso
  if (soCancelar) {
    redirect('/painel/vales-credito?ok=' + encodeURIComponent('Crédito cancelado. Nenhuma conta a pagar foi criada (o dinheiro não saiu do app).'))
  }
  redirect(`/painel/vales-credito${avisoGaveta ? `?erro=${encodeURIComponent(avisoGaveta.trim())}` : ''}`)
}
