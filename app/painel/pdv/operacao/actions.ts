'use server'

import { createServiceClient, requirePermissao, podeAcessarLoja } from '@/lib/supabase/server'
import { logAtividade } from '@/lib/log-atividade'
import { abaterNaDivida } from '@/lib/abater-divida'
import { grupoDoTelegram, resolverPixDoDia } from '@/lib/pix-do-dia'
import { lojaAtivaDoCookie } from '@/lib/lojas-usuario'
import { erroBaixaPixRepetida } from '@/lib/baixa-pix-fornecedor'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { formatBRL } from '@/lib/utils'

export type ActionState = { ok: boolean; message: string } | null

// Dinheiro em reais legível ("1.234,56") — a mensagem da baixa é lida no balcão.
const brl = (v: number) => formatBRL(v)

export async function abrirCaixa(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const usuario = await requirePermissao('pdv', formData.get('access_token') as string)
    const supabase = await createServiceClient()
    const lojaId = (formData.get('loja_id') as string | null) || null

    // Atendente só abre caixa da SUA loja — evita abrir a loja errada por engano
    if (!(await podeAcessarLoja(usuario.id, lojaId))) {
      return { ok: false, message: 'Você não tem acesso ao caixa desta loja.' }
    }

    // Impede caixa duplo — agora POR LOJA (cada loja tem o seu caixa)
    let qExist = supabase.from('caixas').select('id').eq('status', 'aberto').limit(1)
    if (lojaId) qExist = qExist.eq('loja_id', lojaId)
    const { data: existente } = await qExist.maybeSingle()
    if (existente) return { ok: false, message: 'Já existe um caixa aberto nesta loja. Feche ele antes de abrir outro.' }

    const valorAbertura = Math.max(0, parseFloat(formData.get('valor_abertura') as string) || 0)
    const { data: criado, error } = await supabase.from('caixas').insert({
      valor_abertura: valorAbertura,
      obs_abertura: (formData.get('obs_abertura') as string) || null,
      status: 'aberto',
      loja_id: lojaId,
      aberto_por: usuario.id,
    }).select('id').single()
    if (error) return { ok: false, message: error.message }


    await logAtividade('caixa.abrir', {
      loja_id: lojaId,
      valor_abertura: Math.max(0, parseFloat(formData.get('valor_abertura') as string) || 0),
    }, usuario, '/painel/pdv/operacao')
    redirect(`/painel/pdv/operacao?aberto=1${lojaId ? `&loja=${lojaId}` : ''}`)
  } catch (e: unknown) {
    if (e instanceof Error && e.message === 'NEXT_REDIRECT') throw e
    return { ok: false, message: 'Erro ao abrir caixa.' }
  }
}

export async function fecharCaixa(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const usuario = await requirePermissao('pdv', formData.get('access_token') as string)
    const id = formData.get('caixa_id') as string
    if (!id) return { ok: false, message: 'Caixa não identificado.' }

    const raw = formData.get('valor_fechamento') as string
    const valorFechamento = parseFloat(raw)
    if (raw === '' || isNaN(valorFechamento) || valorFechamento < 0) {
      return { ok: false, message: 'Informe o valor contado no caixa.' }
    }

    const supabase = await createServiceClient()

    // Busca caixa p/ obter aberto_em
    const { data: caixa } = await supabase
      .from('caixas')
      .select('aberto_em, loja_id')
      .eq('id', id)
      .eq('status', 'aberto')
      .maybeSingle()
    if (!caixa) return { ok: false, message: 'Caixa não encontrado ou já fechado.' }

    // Atendente só fecha caixa da SUA loja
    if (!(await podeAcessarLoja(usuario.id, (caixa as { loja_id?: string | null }).loja_id ?? null))) {
      return { ok: false, message: 'Você não tem acesso ao caixa desta loja.' }
    }

    // DINHEIRO QUE SAIU SEM DESTINO trava o fechamento (regra do dono, 06/11):
    // retirada do caixa precisa ter lançamento (despesa paga ou transferência).
    // Sem isso o dinheiro sai da gaveta e o sistema não sabe pra onde foi — o
    // fechamento fecha certinho e ninguém enxerga (achado no caixa de 03/11:
    // 15,00 "taxa jhonatan" + 60,00 "motoboy" saíram sem lançamento nenhum).
    //
    // Só DINHEIRO trava: a régua tem que ser a mesma do calcular_valor_esperado,
    // que soma apenas forma dinheiro. Retirada gravada em PIX não tirou cédula da
    // gaveta — travar por ela impedia de fechar um caixa que estava certo. O que
    // não é dinheiro vira AVISO na tela (avisos-caixa), não bloqueio.
    const { data: semDestino } = await supabase
      .from('movimentos_caixa')
      .select('valor, motivo, tipo')
      .eq('caixa_id', id)
      .is('lancamento_id', null)
      .in('tipo', ['retirada', 'sangria'])
      .ilike('forma_pagamento', '%dinheiro%')
    const totalSemDestino = (semDestino ?? []).reduce((s, m) => s + Number((m as { valor?: number }).valor ?? 0), 0)
    if (totalSemDestino > 0.005) {
      const detalhe = (semDestino ?? [])
        .slice(0, 6)
        .map((m) => `R$ ${Number((m as { valor?: number }).valor ?? 0).toFixed(2)} (${(m as { motivo?: string }).motivo ?? 'sem motivo'})`)
        .join(' · ')
      return {
        ok: false,
        message:
          `Saíram R$ ${totalSemDestino.toFixed(2)} do caixa sem destino: ${detalhe}. ` +
          'Para destinar: no Financeiro, marque a despesa como Paga com a caixinha "Saiu da gaveta" marcada ' +
          '(ou registre a transferência pro cofre/banco). Registrar a retirada na mão e lançar a despesa separada ' +
          'não liga as duas — e o dinheiro fica sem rastro.',
      }
    }

    // Verifica limite de divergência configurado.
    // O "esperado" agora é calculado NO SERVIDOR (RPC) — não confia no valor do
    // navegador, que dava pra editar e esconder falta de dinheiro na gaveta.
    const { data: esperadoRpc, error: erroEsperado } = await supabase.rpc('calcular_valor_esperado', { p_caixa_id: id })
    if (erroEsperado) return { ok: false, message: `Não consegui calcular o esperado do caixa: ${erroEsperado.message}` }
    const valorEsperado = Number(esperadoRpc) || 0
    const divergencia = valorFechamento - valorEsperado
    const { data: cfgPdv } = await supabase
      .from('configuracoes')
      .select('valor')
      .eq('chave', 'pdv')
      .maybeSingle()
    const limiteDivergencia: number = (cfgPdv?.valor as Record<string, number> | null)?.limite_divergencia ?? 0
    if (limiteDivergencia > 0 && Math.abs(divergencia) > limiteDivergencia) {
      return {
        ok: false,
        message: `Divergência de R$ ${Math.abs(divergencia).toFixed(2)} ultrapassa o limite configurado de R$ ${limiteDivergencia.toFixed(2)}. Corrija a contagem ou contate o supervisor.`,
      }
    }

    const { error } = await supabase
      .from('caixas')
      .update({
        status: 'fechado',
        valor_fechamento: valorFechamento,
        obs_fechamento: (formData.get('obs_fechamento') as string) || null,
        fechado_em: new Date().toISOString(),
      })
      .eq('id', id)
      .eq('status', 'aberto')
    if (error) return { ok: false, message: error.message }

    // BAIXA AUTOMÁTICA DOS PIX QUE FORAM AO FORNECEDOR (decisão do dono, 11/11/2026).
    // Ao fechar o caixa, o que os clientes mandaram direto na chave do fornecedor vira
    // baixa na dívida, sem ninguém precisar clicar. O que impede contar duas vezes: só
    // baixa o que ainda não foi abatido hoje — o histórico de cada nota guarda o que já
    // entrou naquele dia.
    await baixarPixDoDiaAutomatico(supabase, id, (caixa as { loja_id?: string | null }).loja_id ?? null, (caixa as { aberto_em?: string | null }).aberto_em ?? null)

    await logAtividade('caixa.fechar', {
      caixa_id: id,
      valor_esperado: valorEsperado,
      valor_contado: valorFechamento,
      divergencia,
      // o operador viu os avisos de regra e confirmou? fica registrado junto do
      // fechamento — é o que permite cobrar depois "você fechou com Pix sem baixa"
      ciente_dos_avisos: (formData.get('ciente') as string) === '1',
    }, usuario, '/painel/pdv/operacao')
    redirect(`/painel/pdv/operacao?fechado=1&esperado=${valorEsperado}&contado=${valorFechamento}`)
  } catch (e: unknown) {
    if (e instanceof Error && e.message === 'NEXT_REDIRECT') throw e
    return { ok: false, message: 'Erro ao fechar caixa.' }
  }
}

// Baixa automática do "PIX do dia" ao fechar o caixa: para cada fornecedor que recebeu
// PIX de cliente, abate na dívida o que ainda NÃO foi abatido nesta sessão.
// Falha aqui não impede o fechamento (o caixa já fechou): fica no log do servidor.
//
// O QUE ELE RESOLVEU FICA GRAVADO em `caixas.pix_resolucao` — janela usada, resolvido,
// abatido e crédito por fornecedor, o que era a nossa conta e o que não foi
// identificado. Sem esse registro, auditar "os PIX fecharam?" exige reconstruir a conta
// a partir dos comprovantes — e reconstruir erra: em 12/11/2026 a conta foi refeita três
// vezes (1.863,10, depois 234,40) porque comprovante reenviado ao grupo entrava como
// pagamento. Com o registro, auditar é ler.
async function baixarPixDoDiaAutomatico(
  supabase: Awaited<ReturnType<typeof createServiceClient>>,
  caixaId: string,
  lojaId: string | null,
  abertoEm: string | null,
) {
  if (!lojaId || !abertoEm) return
  try {
    const destinos = await resolverPixDoDia(supabase, lojaId, abertoEm)
    const fornecedores = destinos.filter((d) => !d.propria && d.fornecedorId && d.total > 0.005)

    const registro: {
      janela: { de: string; ate: string }
      fornecedores: { nome: string; fornecedorId: string; resolvido: number; abatido: number; credito: number; comprovantes: number }[]
      contaPropria: { nome: string; total: number; comprovantes: number }[]
      naoIdentificado: { total: number; comprovantes: number }
      naoAbatido: number
      /** comprovantes cuja mensagem já foi apagada do grupo — contam, mas não estão lá */
      apagadosNoGrupo?: { comprovantes: number; total: number }
    } = {
      janela: { de: abertoEm, ate: new Date().toISOString() },
      fornecedores: [],
      contaPropria: [],
      naoIdentificado: { total: 0, comprovantes: 0 },
      naoAbatido: 0,
    }
    for (const d of destinos) {
      if (d.propria) {
        registro.contaPropria.push({ nome: d.nome, total: d.total, comprovantes: d.comprovantes })
        continue
      }
      if (!d.fornecedorId) {
        registro.naoIdentificado.total = Math.round((registro.naoIdentificado.total + d.total) * 100) / 100
        registro.naoIdentificado.comprovantes += d.comprovantes
      }
    }
    // POR QUE ESTE CAMPO EXISTE: comprovante lido cuja foto foi apagada do grupo continua
    // valendo (o PIX existiu), mas quem confere no Telegram não o encontra e o total do app
    // parece maior do que o grupo mostra — 31/12/2026 em Teresópolis: 26 no app, 23 no
    // grupo, R$ 439,93 de diferença. Guardar quantos são e quanto somam deixa a conta
    // explicada na própria tela.
    {
      const { data: lojaApag } = await supabase.from('lojas').select('nome').eq('id', lojaId).maybeSingle()
      const chat = await grupoDoTelegram(supabase, (lojaApag as { nome?: string } | null)?.nome ?? '')
      if (chat) {
        // Mesma régua do fechamento: duplicado e nao_comprovante fora, e o MESMO ID de
        // transação conta uma vez só (na primeira vez que chegou). Sem isso, o reenvio de
        // um PIX apagado entrava como se fosse outro apagado — contou 4 em vez de 3.
        const { data: compsJanela } = await supabase.from('comprovantes_pix')
          .select('valor, status, transacao_id, recebido_em')
          .eq('telegram_chat_id', chat).gte('recebido_em', abertoEm).order('recebido_em')
        const vistos = new Set<string>()
        const apagados = ((compsJanela ?? []) as { valor: number | null; status: string | null; transacao_id: string | null }[])
          .filter((c) => {
            if (['nao_comprovante', 'furo', 'duplicado'].includes(c.status ?? '')) return false
            const tx = String(c.transacao_id ?? '').trim()
            if (tx) { if (vistos.has(tx)) return false; vistos.add(tx) }
            return true
          })
          .filter((c) => c.status === 'apagado')
        if (apagados.length) {
          registro.apagadosNoGrupo = {
            comprovantes: apagados.length,
            total: Math.round(apagados.reduce((s, c) => s + (Number(c.valor) || 0), 0) * 100) / 100,
          }
        }
      }
    }

    // "já abatido" = o que ESTA sessão de caixa já abateu, não o dia todo.
    //
    // Antes comparava só a DATA (e ainda em UTC): quando a loja fechava o caixa duas
    // vezes no mesmo dia, o segundo fechamento descontava do total do dia o que o
    // primeiro já tinha abatido — e esse dinheiro nunca mais era abatido. Foi o caso da
    // ADL em 12/11/2026: 4.222,40 de PIX na janela, 440,40 abatidos de manhã, e o
    // fechamento da noite abateu só 3.599,00 — 440,40 de PIX de cliente ficaram sem
    // baixa. O instante de abertura resolve os dois lados (sessão certa, fuso certo).
    const desdeMs = new Date(abertoEm).getTime()
    const mesDaSessao = new Date(abertoEm).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }).slice(0, 7) + '-01'
    for (const d of fornecedores) {
      const { data: notasHoje } = await supabase.from('lancamentos')
        .select('historico_pagamentos')
        .eq('tipo', 'pagar').eq('pessoa_id', d.fornecedorId!).gte('data_vencimento', mesDaSessao)
      // "desta sessão" é o carimbo do caixa no histórico; pela data só vale para o que foi
      // gravado antes do carimbo existir. Sem isso, o abatimento do fechamento da OUTRA loja,
      // que fecha no mesmo dia depois deste, passava por "já abatido aqui" e a baixa deste
      // PIX nunca acontecia (Petrópolis 23/12/2026: R$ 141,50 da ZL ficaram sem baixa).
      const jaAbatido = (notasHoje ?? []).reduce((t, n) => {
        const hist = Array.isArray(n.historico_pagamentos) ? (n.historico_pagamentos as { valor: number; forma: string; data: string; caixa_id?: string | null }[]) : []
        return t + hist
          .filter((h) => h.forma === 'PIX do cliente ao fornecedor'
            && (h.caixa_id ? h.caixa_id === caixaId : new Date(h.data).getTime() >= desdeMs))
          .reduce((s, h) => s + Number(h.valor ?? 0), 0)
      }, 0)
      const falta = Math.round((d.total - jaAbatido) * 100) / 100
      if (falta <= 0.005) {
        // já abatido nesta sessão: registra como resolvido e abatido (nada a fazer)
        registro.fornecedores.push({ nome: d.fornecedorNome ?? d.nome, fornecedorId: d.fornecedorId!, resolvido: d.total, abatido: Math.round(jaAbatido * 100) / 100, credito: 0, comprovantes: d.comprovantes })
        continue
      }

      const r = await abaterNaDivida(
        supabase,
        d.fornecedorNome ?? d.nome,
        lojaId,
        falta,
        `Crédito de PIX do cliente — ${d.fornecedorNome ?? d.nome} (fechamento de caixa)`,
        'PIX do cliente ao fornecedor',
        d.fornecedorId,
        null,
        caixaId,
      )
      if (!r.ok) {
        console.error('fecharCaixa: baixa automática do PIX do dia falhou para', d.fornecedorNome, r.erro)
        registro.naoAbatido = Math.round((registro.naoAbatido + falta) * 100) / 100
        continue
      }
      registro.fornecedores.push({
        nome: d.fornecedorNome ?? d.nome,
        fornecedorId: d.fornecedorId!,
        resolvido: d.total,
        abatido: Math.round((falta - r.credito) * 100) / 100,
        credito: r.credito,
        comprovantes: d.comprovantes,
      })
    }

    // grava o rastro mesmo quando só havia PIX da própria conta (antes saía cedo e
    // não ficava registro nenhum)
    const { error: erroRastro } = await supabase.from('caixas')
      .update({ pix_resolucao: registro }).eq('id', caixaId)
    if (erroRastro) console.error('fecharCaixa: rastro do PIX do dia não gravou:', erroRastro.message)

    if (!fornecedores.length) return
    // A tela do Financeiro mostra a dívida: precisa saber que ela mudou.
    revalidatePath('/painel/financeiro')
    revalidatePath('/painel/contas')
  } catch (e) {
    console.error('fecharCaixa: baixa automática do PIX do dia', e instanceof Error ? e.message : e)
  }
}

export async function registrarReforco(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const usuario = await requirePermissao('pdv', formData.get('access_token') as string)
    const caixaId = formData.get('caixa_id') as string
    const valor = parseFloat(formData.get('valor') as string) || 0
    if (!caixaId) return { ok: false, message: 'Caixa não identificado.' }
    if (valor <= 0) return { ok: false, message: 'Informe um valor maior que zero.' }

    const supabase = await createServiceClient()
    // Trava: não registrar em caixa já fechado (corrida entre abas — fechou noutra tela)
    const { data: cx } = await supabase.from('caixas').select('status, loja_id').eq('id', caixaId).maybeSingle()
    if (!cx || cx.status !== 'aberto') return { ok: false, message: 'Este caixa não está mais aberto.' }
    // Trava de loja: só mexe em caixa da loja que o usuário pode acessar (evita
    // reforço/retirada na loja errada — mesma regra de abrir/fechar caixa).
    if (!(await podeAcessarLoja(usuario.id, (cx as { loja_id?: string | null }).loja_id ?? null))) {
      return { ok: false, message: 'Você não tem acesso ao caixa desta loja.' }
    }
    const { error } = await supabase.from('movimentos_caixa').insert({
      caixa_id: caixaId,
      tipo: 'reforco',
      motivo: (formData.get('motivo') as string) || null,
      forma_pagamento: (formData.get('forma_pagamento') as string) || 'Dinheiro',
      valor,
    })
    if (error) return { ok: false, message: error.message }

    await logAtividade('caixa.reforco', {
      caixa_id: caixaId,
      forma: (formData.get('forma_pagamento') as string) || 'Dinheiro',
      valor,
      motivo: (formData.get('motivo') as string) || null,
    }, usuario, '/painel/pdv/operacao')
    revalidatePath('/painel/pdv/operacao')
    return { ok: true, message: 'Reforço registrado com sucesso.' }
  } catch (e) {
    return { ok: false, message: 'Erro ao registrar reforço.' }
  }
}

export async function registrarRetirada(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const usuario = await requirePermissao('pdv', formData.get('access_token') as string)
    const caixaId = formData.get('caixa_id') as string
    const valor = parseFloat(formData.get('valor') as string) || 0
    if (!caixaId) return { ok: false, message: 'Caixa não identificado.' }
    if (valor <= 0) return { ok: false, message: 'Informe um valor maior que zero.' }

    const supabase = await createServiceClient()
    // Trava: não registrar em caixa já fechado (corrida entre abas — fechou noutra tela)
    const { data: cx } = await supabase.from('caixas').select('status, loja_id').eq('id', caixaId).maybeSingle()
    if (!cx || cx.status !== 'aberto') return { ok: false, message: 'Este caixa não está mais aberto.' }
    // Trava de loja: só mexe em caixa da loja que o usuário pode acessar (evita
    // reforço/retirada na loja errada — mesma regra de abrir/fechar caixa).
    if (!(await podeAcessarLoja(usuario.id, (cx as { loja_id?: string | null }).loja_id ?? null))) {
      return { ok: false, message: 'Você não tem acesso ao caixa desta loja.' }
    }
    // RETIRADA É DINHEIRO. Sangria é cédula que sai da gaveta; PIX está no banco e
    // cartão na maquininha. Retirada em PIX não mexe no esperado da gaveta (a RPC
    // calcular_valor_esperado só soma forma dinheiro) e ainda travava o fechamento,
    // porque a trava recusa retirada sem destino escrito. Quem tirou dinheiro da
    // CONTA registra em Contas → transferência, ou no Financeiro como conta paga.
    const forma = ((formData.get('forma_pagamento') as string) || 'Dinheiro').trim()
    if (!/dinheiro/i.test(forma)) {
      return {
        ok: false,
        message: `Retirada é só de dinheiro da gaveta — "${forma}" não sai da gaveta. ` +
          'Para dinheiro que saiu da conta, use Contas → transferência ou lance a despesa no Financeiro e clique Pago.',
      }
    }
    const { error } = await supabase.from('movimentos_caixa').insert({
      caixa_id: caixaId,
      tipo: 'retirada',
      motivo: (formData.get('motivo') as string) || null,
      forma_pagamento: forma,
      valor,
    })
    if (error) return { ok: false, message: error.message }

    await logAtividade('caixa.retirada', {
      caixa_id: caixaId,
      forma,
      valor,
      motivo: (formData.get('motivo') as string) || null,
    }, usuario, '/painel/pdv/operacao')
    revalidatePath('/painel/pdv/operacao')
    return { ok: true, message: 'Retirada registrada com sucesso.' }
  } catch (e) {
    return { ok: false, message: 'Erro ao registrar retirada.' }
  }
}

// ─── Baixa do fornecedor pago pelo PIX do cliente ────────────────────────────
// O cliente paga direto na chave do fornecedor: o dinheiro NUNCA entra na conta
// nem na gaveta. O que acontece é só isto: a dívida da compra diminui.
// Por isso aqui NÃO se mexe em movimentos_caixa nem em conta_id — quem tirasse
// dinheiro de uma conta estaria inventando uma saída que não existiu (e o saldo
// da conta iria a negativo sozinho). O pagamento é lançado em ordem de
// vencimento (o mais velho primeiro), igual à planilha que o dono já usa.
//
// Trava de mês fechado: NÃO se aplica. O fato que acontece é o PAGAMENTO, hoje,
// no mês corrente; o lançamento de compra (competência) não é tocado. Baixar
// conta a pagar não muda resultado de mês nenhum — só o saldo devedor.
export async function baixarPixDoFornecedor(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const usuario = await requirePermissao('pdv', formData.get('access_token') as string)
    const pessoaId = (formData.get('pessoa_id') as string | null) || ''
    const valor = Math.round((parseFloat((formData.get('valor') as string) ?? '') || 0) * 100) / 100
    if (!pessoaId) return { ok: false, message: 'Fornecedor não identificado.' }
    if (valor <= 0) return { ok: false, message: 'Informe um valor maior que zero.' }

    const supabase = await createServiceClient()
    const { data: pessoa } = await supabase.from('pessoas').select('id, nome').eq('id', pessoaId).maybeSingle()
    if (!pessoa) return { ok: false, message: 'Fornecedor não encontrado no cadastro.' }

    const { data: abertos, error: erroBusca } = await supabase
      .from('lancamentos')
      .select('id, valor, valor_pago, status, historico_pagamentos, data_vencimento')
      .eq('tipo', 'pagar')
      .eq('pessoa_id', pessoaId)
      .neq('status', 'cancelado')
      .neq('status', 'pago')
      .order('data_vencimento', { ascending: true, nullsFirst: false })
    if (erroBusca) return { ok: false, message: erroBusca.message }

    const lista = (abertos ?? [])
      .map((l) => ({
        id: l.id as string,
        valor: Number(l.valor ?? 0),
        pago: Number(l.valor_pago ?? 0),
        historico: Array.isArray(l.historico_pagamentos) ? (l.historico_pagamentos as { valor: number; forma: string; data: string; tipo?: string }[]) : [],
      }))
      .filter((l) => l.valor - l.pago > 0.005)
    if (lista.length === 0) return { ok: false, message: `Não há dívida em aberto com ${pessoa.nome}.` }

    const totalAberto = Math.round(lista.reduce((s, l) => s + (l.valor - l.pago), 0) * 100) / 100
    if (valor > totalAberto + 0.005) {
      return { ok: false, message: `O valor passa da dívida em aberto (${brl(totalAberto)}). Corrija o valor.` }
    }

    const agora = new Date().toISOString()
    let baixado = 0

    // TRAVA DA BAIXA REPETIDA (ver lib/baixa-pix-fornecedor.ts): dois cliques seguidos
    // em 30/12/2026 abateram R$ 447,00 duas vezes no ZL. O limite agora é o que o PIX
    // do dia resolveu menos o que já foi abatido NESTA sessão — a mesma conta do
    // fechamento. A sessão vem do caixa_id da tela (quando vem); sem ele, cai no caixa
    // aberto da loja ativa. Sem caixa/loja, vale só o limite da dívida, como antes.
    let caixaDaBaixa: string | null = null
    try {
      const caixaDoForm = (formData.get('caixa_id') as string | null) || null
      let caixa: { id: string; loja_id: string | null; aberto_em: string | null } | null = null
      if (caixaDoForm) {
        const { data: cx } = await supabase.from('caixas')
          .select('id, loja_id, aberto_em').eq('id', caixaDoForm).maybeSingle()
        const c = cx as { id: string; loja_id: string | null; aberto_em: string | null } | null
        if (c && await podeAcessarLoja(usuario.id, c.loja_id)) caixa = c
      } else {
        const lojaDaBaixa = await lojaAtivaDoCookie()
        if (lojaDaBaixa) {
          const { data: cx } = await supabase.from('caixas').select('id, loja_id, aberto_em')
            .eq('status', 'aberto').eq('loja_id', lojaDaBaixa)
            .order('aberto_em', { ascending: false }).limit(1).maybeSingle()
          caixa = (cx as { id: string; loja_id: string | null; aberto_em: string | null } | null) ?? null
        }
      }
      const lojaDaBaixa = caixa?.loja_id ?? null
      const abertoEm = caixa?.aberto_em ?? null
      if (lojaDaBaixa && abertoEm && caixa) {
        caixaDaBaixa = caixa.id
        const destinos = await resolverPixDoDia(supabase, lojaDaBaixa, abertoEm)
        // soma TODOS os destinos do fornecedor (ele pode aparecer com dois nomes/chaves
        // no grupo); pegar só o primeiro subcontava o resolvido e travava baixa boa.
        const resolvido = Math.round(destinos
          .filter((d) => !d.propria && d.fornecedorId === pessoaId)
          .reduce((s, d) => s + Number(d.total ?? 0), 0) * 100) / 100
        const desdeMs = new Date(abertoEm).getTime()
        const mesDaSessao = new Date(abertoEm).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }).slice(0, 7) + '-01'
        const { data: notasFor } = await supabase.from('lancamentos')
          .select('historico_pagamentos')
          .eq('tipo', 'pagar').eq('pessoa_id', pessoaId).gte('data_vencimento', mesDaSessao)
        // Mesma régua do fechamento: o carimbo do caixa no histórico manda; pela data só
        // vale o que foi gravado antes do carimbo existir. Sem isso, o abatimento do
        // fechamento da OUTRA loja no mesmo dia passaria por "já abatido aqui".
        const jaAbatido = ((notasFor ?? []) as { historico_pagamentos: unknown }[]).reduce((t, n) => {
          const hist = Array.isArray(n.historico_pagamentos)
            ? (n.historico_pagamentos as { valor?: number; forma?: string; data?: string; caixa_id?: string | null }[]) : []
          return t + hist
            .filter((hh) => hh.forma === 'PIX do cliente ao fornecedor'
              && (hh.caixa_id ? hh.caixa_id === caixa.id : hh.data && new Date(hh.data).getTime() >= desdeMs))
            .reduce((s, hh) => s + Number(hh.valor ?? 0), 0)
        }, 0)
        const erroRepetida = erroBaixaPixRepetida({
          valor,
          resolvido,
          jaAbatido,
          nomeFornecedor: pessoa.nome,
        })
        if (erroRepetida) return { ok: false, message: erroRepetida }
      }
    } catch (e) {
      console.error('baixarPixDoFornecedor: trava de baixa repetida não rodou — segue com o limite da dívida', e)
    }

    // Baixa o valor na dívida do fornecedor pela MESMA função que o Financeiro e a troca
    // usam (lib/abater-divida.ts): a nota encolhe e, quando zera, sai dos pendentes.
    // Antes este caminho gravava `valor_pago` e marcava a nota como 'paga', o que fazia
    // a tela contar o mesmo dinheiro em "pendente" e em "já pago" — e a dívida do
    // fornecedor não batia com a planilha do dono.
    // Sem filtro de loja de propósito: o bloco "PIX do dia" calcula a dívida do
    // fornecedor somando as duas lojas, então a baixa tem que seguir a mesma régua.
    const r = await abaterNaDivida(
      supabase,
      pessoa.nome,
      null,
      valor,
      `Crédito de PIX do cliente — ${pessoa.nome}`,
      'PIX do cliente ao fornecedor',
      pessoaId,
      null,
      caixaDaBaixa,
    )
    if (!r.ok) return { ok: false, message: r.erro ?? 'Não deu pra abater na dívida do fornecedor.' }
    baixado = Math.round((valor - r.credito) * 100) / 100

    await logAtividade('fornecedor.baixa_pix_cliente', {
      pessoa_id: pessoaId,
      fornecedor: pessoa.nome,
      valor: Math.round(baixado * 100) / 100,
      comprovantes: Number(formData.get('comprovantes') ?? 0) || null,
    }, usuario, '/painel/pdv/operacao')
    revalidatePath('/painel/pdv/operacao')
    revalidatePath('/painel/financeiro')
    revalidatePath('/painel/contas')
    return {
      ok: true,
      message: `Baixa de ${brl(baixado)} em ${pessoa.nome}. Dívida agora: ${brl(Math.max(0, totalAberto - baixado))}.`,
    }
  } catch (e) {
    return { ok: false, message: 'Erro ao dar baixa no fornecedor.' }
  }
}
