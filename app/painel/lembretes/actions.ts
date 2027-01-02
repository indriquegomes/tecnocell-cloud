'use server'

import { createServiceClient, requireAuth, requirePermissao } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { pessoaIdPorNome } from '@/lib/pessoa-por-nome'
import { vinculoEncerrado } from '@/lib/vinculo'
import { hojeSP } from '@/lib/lembretes'
import { dataEmMesFechado } from '@/lib/fechamento'
import { contaFixaDoTitulo, competenciaDoPagamento, descricaoDoPagamento, lojaDoTitulo } from '@/lib/conta-fixa'
import { contaDaForma } from '@/lib/conta-da-forma'

export type ActionState = { ok: boolean; message: string } | null

function diasDoForm(fd: FormData): number[] {
  // checkbox: fd.getAll(), NUNCA fd.get() — com hidden junto, o get() pega o hidden
  const dias = fd.getAll('dias').map((d) => Number(d)).filter((n) => n >= 0 && n <= 6)
  return [...new Set(dias)].sort()
}

export async function salvarLembrete(_prev: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const token = fd.get('access_token') as string
    const usuario = await requirePermissao('lembretes', token)

    const titulo = (fd.get('titulo') as string ?? '').trim()
    const hora = (fd.get('hora') as string ?? '').trim()
    const dias = diasDoForm(fd)
    // Dia do mês (mensal): 31 = último dia do mês. Vazio = segue por dia da semana.
    const diaMesRaw = ((fd.get('dia_mes') as string) ?? '').trim()
    const dia_mes = diaMesRaw ? Math.min(31, Math.max(1, Number(diaMesRaw) || 0)) || null : null

    if (!titulo) return { ok: false, message: 'Escreva o que precisa ser feito.' }
    if (!hora) return { ok: false, message: 'Informe o horário.' }
    if (dias.length === 0 && !dia_mes) return { ok: false, message: 'Escolha pelo menos um dia da semana, ou um dia do mês.' }

    // "para" vem como "perfil:<id>" | "cargo:<id>" | "todos"
    const para = (fd.get('para') as string) ?? 'todos'
    const perfil_id = para.startsWith('perfil:') ? para.slice(7) : null
    const cargo_id = para.startsWith('cargo:') ? para.slice(6) : null
    const tipo = ((fd.get('tipo') as string) ?? 'rotina').trim() || 'rotina'
    const valorRaw = ((fd.get('valor') as string) ?? '').trim()
    const valor = tipo === 'pagamento' && valorRaw ? (Number(valorRaw) || 0) : null
    const chave_pix = tipo === 'pagamento' ? (((fd.get('chave_pix') as string) ?? '').trim() || null) : null

    const supabase = await createServiceClient()
    const id = (fd.get('id') as string) || null
    const dados = {
      titulo,
      descricao: ((fd.get('descricao') as string) ?? '').trim() || null,
      perfil_id,
      cargo_id,
      hora,
      dias,
      dia_mes,
      tipo,
      valor,
      chave_pix,
      // hidden + checkbox: getAll().includes('1') — o get() pegaria sempre o hidden
      ativo: fd.getAll('ativo').includes('1'),
      updated_at: new Date().toISOString(),
    }

    const { error } = id
      ? await supabase.from('lembretes').update(dados).eq('id', id)
      : await supabase.from('lembretes').insert({ ...dados, criado_por: usuario.id })

    if (error) return { ok: false, message: error.message }

    revalidatePath('/painel/lembretes')
    revalidatePath('/painel', 'layout')
    return { ok: true, message: id ? 'Lembrete atualizado.' : 'Lembrete criado.' }
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'Erro ao salvar.' }
  }
}

export async function excluirLembrete(_prev: ActionState, fd: FormData): Promise<ActionState> {
  try {
    await requirePermissao('lembretes', fd.get('access_token') as string)
    const supabase = await createServiceClient()
    const { error } = await supabase.from('lembretes').delete().eq('id', fd.get('id') as string)
    if (error) return { ok: false, message: error.message }
    revalidatePath('/painel/lembretes')
    revalidatePath('/painel', 'layout')
    return { ok: true, message: 'Lembrete excluído.' }
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'Erro ao excluir.' }
  }
}

// LANÇA O PAGAMENTO NO FINANCEIRO.
//
// Regra do dono: pagamento recorrente marcado como pago entra no financeiro
// sozinho — antes só marcava o lembrete e o dinheiro nunca aparecia nas contas.
//
// Cuidados:
//  - id fixo por lembrete + data: marcar duas vezes não duplica (código 23505 é
//    engolido de propósito, é o mesmo pagamento);
//  - mês fechado não recebe lançamento retroativo (mesma trava do resto do app);
//  - sem valor no lembrete, não lança nada;
//  - a pessoa sai do título ("Pagamento: NOME") e a loja do cadastro dela.
// ── CONTA FIXA x SALÁRIO ───────────────────────────────────────────────────
// A classificação (categoria + competência + descrição) vive em lib/conta-fixa.ts,
// com teste próprio: aqui só se usa.
async function lancarPagamentoRecorrente(
  supabase: Awaited<ReturnType<typeof createServiceClient>>,
  lembreteId: string,
  data: string,
  valorInformado?: number | null,
): Promise<void> {
  const { data: lembrete } = await supabase
    .from('lembretes')
    .select('titulo, valor, tipo, dia_mes')
    .eq('id', lembreteId)
    .maybeSingle()
  const l = lembrete as { titulo?: string; valor?: number | null; tipo?: string | null; dia_mes?: number | null } | null
  if (!l || (l.tipo ?? 'rotina') !== 'pagamento') return
  // Valor FIXO quando o lembrete tem valor; quando não tem (salário que varia por
  // semana), vale o valor digitado na hora de marcar pago. Sem os dois, não lança —
  // lançar zero esconderia o pagamento no financeiro.
  const valor = Number(l.valor ?? 0) > 0 ? Number(l.valor) : Number(valorInformado ?? 0)
  if (!(valor > 0)) return
  if (await dataEmMesFechado(supabase, data)) return

  const nome = (l.titulo ?? '').replace(/^pagamento:\s*/i, '').trim()
  if (!nome) return
  const conta = contaFixaDoTitulo(nome)
  const { data: perfil } = await supabase
    .from('perfis')
    .select('nome, pdv_loja_id, data_demissao')
    .ilike('nome', nome)
    .maybeSingle()
  const p = perfil as { nome?: string; pdv_loja_id?: string | null; data_demissao?: string | null } | null
  // Desligado não recebe pagamento recorrente: o lembrete dele pode ficar ativo
  // (ninguém lembra de desativar) e seguiria lançando salário de quem já saiu.
  if (vinculoEncerrado(p?.data_demissao, new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }))) return
  const pessoa = p?.nome ?? nome
  // Competência e descrição: conta fixa é do MÊS (vence todo mês, não é parcela);
  // salário continua "semana de dd/mm", que é como a folha sempre foi lançada.
  const competencia = competenciaDoPagamento(data, conta.fixa)
  const descricao = descricaoDoPagamento(conta.fixa ? pessoa : nome, data, conta)

  // LOJA do lançamento: a do cadastro (salário) ou a escrita no título da conta fixa
  // — o lembrete não tem coluna de loja. Pagamento sem loja não entra no relatório de
  // nenhuma das duas lojas (foi o que a conferência do Saúde acusou nos dois
  // Pró-labore de 31/12/2026, criados aqui).
  let lojaId = p?.pdv_loja_id ?? null
  if (!lojaId && conta.fixa) {
    const { data: lojas } = await supabase.from('lojas').select('id, nome')
    lojaId = lojaDoTitulo(nome, (lojas ?? []) as { id: string; nome: string }[])
  }
  // CONTA de onde o dinheiro saiu: 'PIX' é a forma deste caminho, e a régua de
  // forma → conta é a mesma do Financeiro (`lib/conta-da-forma.ts`). Sem conta o
  // valor não baixa em conta nenhuma e o saldo do banco fica inflado.
  const contaId = await contaDaForma(supabase, 'PIX', lojaId)

  // TRAVA DE DUPLICATA: esta rotina já gerou duas linhas para a MESMA semana (uma pela
  // geração em lote, outra por este lembrete), e o mês fechou com o salário pago duas
  // vezes. Antes de inserir, procura a linha da mesma pessoa na mesma semana: se
  // existir, ela é a verdade — completa em vez de criar a segunda. Na conta fixa o par
  // é categoria + competência (mês): marcar duas vezes não lança o mês duas vezes.
  let qExistente = supabase
    .from('lancamentos')
    .select('id, status, valor')
    .eq('tipo', 'pagar')
    .eq('categoria', conta.categoria)
    .ilike('descricao', '%' + competencia + '%')
  if (!conta.fixa) qExistente = qExistente.eq('pessoa_nome', pessoa)
  const { data: jaTem } = await qExistente.maybeSingle()
  const existente = jaTem as { id: string; status: string | null; valor: number | null } | null
  if (existente) {
    if (existente.status === 'pago') return   // já lançado: nada a fazer
    const { error: erroUp } = await supabase.from('lancamentos').update({
      status: 'pago',
      valor_pago: Number(existente.valor ?? 0) || valor,
      // Instante (now), não a data pura: `data_pagamento` é momento, e data pura
      // gravada em coluna timestamptz vira 21h do dia ANTERIOR em São Paulo.
      data_pagamento: new Date().toISOString(),
      forma_pagamento: 'PIX',
      ...(contaId ? { conta_id: contaId } : {}),
      ...(lojaId ? { loja_id: lojaId } : {}),
      updated_at: new Date().toISOString(),
    }).eq('id', existente.id)
    if (erroUp) console.error('lancarPagamentoRecorrente: baixa do lançamento existente:', erroUp.message)
    return
  }

  const { error } = await supabase.from('lancamentos').insert({
    id: 'pagamento-' + lembreteId + '-' + data,
    descricao,
    valor,
    tipo: 'pagar',
    categoria: conta.categoria,
    pessoa_nome: pessoa,
    // vínculo com a ficha: sem ele o salário fica sem dono na tela da pessoa
    pessoa_id: await pessoaIdPorNome(supabase, pessoa),
    loja_id: lojaId,
    data_competencia: data,
    data_vencimento: data,
    data_pagamento: new Date().toISOString(),
    status: 'pago',
    valor_pago: valor,
    forma_pagamento: 'PIX',
    ...(contaId ? { conta_id: contaId } : {}),
    updated_at: new Date().toISOString(),
  })
  // 23505 = já lançado para este lembrete nesta data. Não é erro.
  if (error && error.code !== '23505') console.error('lancarPagamentoRecorrente:', error.message)
}

// Marcar como FEITO — qualquer um que veja o lembrete pode marcar o seu.
// A trava de duplicata é no banco (unique lembrete_id+data), não aqui.
// EXCEÇÃO: lembrete de PAGAMENTO é do master. Ele lança despesa no financeiro, então
// quem recebe não pode marcar — o funcionário marcaria "pago" sem ter recebido.
export async function marcarFeito(accessToken: string, lembreteId: string): Promise<void> {
  const usuario = await requireAuth(accessToken)
  const supabase = await createServiceClient()
  const { data: lembrete } = await supabase.from('lembretes').select('tipo').eq('id', lembreteId).maybeSingle()
  const ehPagamento = ((lembrete as { tipo?: string | null } | null)?.tipo ?? 'rotina') === 'pagamento'
  if (ehPagamento) await requirePermissao('master', accessToken)
  const { error } = await supabase.rpc('marcar_lembrete_feito', {
    p_lembrete_id: lembreteId,
    p_perfil_id: usuario.id,
    p_data: hojeSP().data,
  })
  if (error) throw new Error(error.message)
  await lancarPagamentoRecorrente(supabase, lembreteId, hojeSP().data)
  revalidatePath('/painel', 'layout')
  revalidatePath('/painel/financeiro')
}

// Pagamento recorrente: o comprovante é OPCIONAL (decisão do dono, 26/10) — o que
// importa é o pagamento entrar no financeiro. A imagem vai
// pro bucket PRIVADO `pagamentos` e o caminho fica gravado no feito — só some depois
// de pagar e provar. Mesmo padrão de upload do clientes/actions.ts.
const EXT_COMPROVANTE: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif',
}

export async function marcarPagamentoFeito(accessToken: string, lembreteId: string, file: File | null, valorInformado?: number | null): Promise<void> {
  // Pagamento é dinheiro do dono: só o master marca (ver marcarFeito).
  const usuario = await requirePermissao('master', accessToken)
  const supabase = await createServiceClient()

  // Comprovante é opcional: se vier, sobe; se não vier, marca pago do mesmo jeito.
  let path: string | null = null
  if (file && file.size > 0) {
    const ext = EXT_COMPROVANTE[file.type]
    if (!ext) throw new Error('Envie uma imagem (JPG, PNG, WEBP ou GIF).')
    path = `pagamentos/${lembreteId}/${hojeSP().data}.${ext}`
    const buffer = Buffer.from(await file.arrayBuffer())
    const { error: upErr } = await supabase.storage.from('pagamentos').upload(path, buffer, {
      contentType: file.type,
      upsert: true,
    })
    if (upErr) throw new Error(upErr.message)
  }

  const { error } = await supabase.rpc('marcar_lembrete_feito', {
    p_lembrete_id: lembreteId,
    p_perfil_id: usuario.id,
    p_data: hojeSP().data,
    ...(path ? { p_comprovante_url: path } : {}),
  })
  if (error) throw new Error(error.message)
  await lancarPagamentoRecorrente(supabase, lembreteId, hojeSP().data, valorInformado)
  revalidatePath('/painel', 'layout')
  revalidatePath('/painel/lembretes')
  revalidatePath('/painel/financeiro')
}
