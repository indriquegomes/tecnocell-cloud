import { createServiceClient, fetchAll, fetchAllIn } from '@/lib/supabase/server'
import { hojeSP, formatBRL, normalizarUsuario } from '@/lib/utils'
import { dinheiroNaGaveta, ehDinheiro, faltaPagarOuReceber, pagoReal, type Lancamento } from '@/lib/financeiro-regras'
import { ehCompensacao } from '@/lib/formas-pagamento'

// O CONFERENTE AUTOMÁTICO.
//
// Roda as regras do dinheiro contra o banco inteiro e devolve o que está
// quebrado, com valor. Não conserta nada: só aponta. É o que substitui o dono
// procurando erro na mão.
//
// Só leitura: nenhuma query aqui escreve, atualiza ou apaga.

type SB = Awaited<ReturnType<typeof createServiceClient>>

export type Gravidade = 'erro' | 'atencao' | 'ok'

export type Achado = {
  chave: string
  titulo: string
  regra: string
  oQueFazer: string
  gravidade: Gravidade
  qtd: number
  valor: number
  exemplos: string[]
}

// Janela das tabelas de movimento (venda, pagamento, caixa, devolução, estoque).
// Lançamento em aberto é sempre conferido inteiro, sem janela.
// ponytail: 31 dias mantém a tela rápida; para varrer o histórico inteiro, subir aqui.
const JANELA_DIAS = 31
const lim = (v: number) => Math.round(v * 100) / 100
const curtos = (arr: string[], n = 3) => arr.slice(0, n).filter(Boolean)

function achado(
  chave: string,
  titulo: string,
  regra: string,
  oQueFazer: string,
  gravidade: Exclude<Gravidade, 'ok'>,
  itens: { valor: number; rotulo: string }[],
): Achado {
  const qtd = itens.length
  return {
    chave,
    titulo,
    regra,
    oQueFazer,
    gravidade: qtd === 0 ? 'ok' : gravidade,
    qtd,
    valor: lim(itens.reduce((s, i) => s + i.valor, 0)),
    exemplos: curtos(itens.map((i) => i.rotulo)),
  }
}

export async function auditarFinanceiro(supabase: SB): Promise<Achado[]> {
  const desde = hojeSP(-JANELA_DIAS)

  // As 10 leituras são independentes: vão todas na MESMA rodada. Antes eram dois
  // lotes em série (7 e depois 3) e a tela pagava uma ida inteira ao banco de
  // espera só porque o código estava escrito em dois blocos.
  // Pagamentos e movimentos vêm pela janela de created_at, não por lista de ids:
  // .in() com milhares de ids virava dezenas de requisições e a tela demorava.
  const [lancamentos, perdoados, perfis, vendas, caixas, devolucoes, estoque, pagamentos, movimentos, formas] = await Promise.all([
    fetchAll<Lancamento & { id: string; loja_id: string | null; pessoa_nome: string | null; pessoa_id: string | null; venda_id: string | null; descricao: string | null; categoria: string | null; forma_pagamento: string | null; conta_id: string | null; devolucao_id: string | null; created_at: string | null; historico_pagamentos: { forma?: string | null; valor?: number | null }[] | null }>(
      (from, to) => supabase.from('lancamentos')
        .select('id, tipo, status, valor, valor_pago, data_pagamento, data_vencimento, loja_id, pessoa_nome, pessoa_id, venda_id, descricao, categoria, forma_pagamento, conta_id, devolucao_id, created_at, historico_pagamentos')
        .order('id').range(from, to)),
    // Dívida PERDOADA por desconto: o app zera o `valor` e guarda o quanto foi
    // perdoado no histórico (RPC aplicar_desconto_fiado). Vem como lista de ids,
    // não a coluna inteira: histórico de milhares de lançamentos pesaria a tela.
    // `filter('cs', ...)` com o JSON em texto: `.contains()` com array devolve
    // "invalid input syntax for type json" (testado em 12/11/2026).
    fetchAll<{ id: string }>(
      (from, to) => supabase.from('lancamentos').select('id')
        .eq('tipo', 'receber').eq('status', 'pago')
        .filter('historico_pagamentos', 'cs', '[{"tipo":"desconto"}]')
        .order('id').range(from, to)),
    fetchAll<{ nome: string | null; pdv_loja_id: string | null }>(
      (from, to) => supabase.from('perfis').select('nome, pdv_loja_id').order('id').range(from, to)),
    fetchAll<{ id: string; numero: number | null; total: number | null; status: string | null; caixa_id: string | null }>(
      (from, to) => supabase.from('vendas')
        .select('id, numero, total, status, caixa_id')
        .eq('uso_interno', false).gte('data', desde).order('id').range(from, to)),
    fetchAll<{ id: string; valor_abertura: number | null; valor_fechamento: number | null; status: string | null }>(
      (from, to) => supabase.from('caixas')
        .select('id, valor_abertura, valor_fechamento, status')
        .gte('aberto_em', desde).order('id').range(from, to)),
    fetchAll<{ id: string; venda_id: string | null; caixa_id: string | null; tipo_credito: string | null; valor_total: number | null; pessoa_nome: string | null }>(
      (from, to) => supabase.from('devolucoes')
        .select('id, venda_id, caixa_id, tipo_credito, valor_total, pessoa_nome')
        .gte('created_at', desde).order('id').range(from, to)),
    // já filtrado no banco: só o que está negativo interessa (19.553 linhas de estoque não vêm todas)
    fetchAll<{ produto_id: string; quantidade: number | null }>(
      (from, to) => supabase.from('estoque').select('produto_id, quantidade').lt('quantidade', 0).order('id').range(from, to)),
    fetchAll<{ venda_id: string; valor: number | null; taxa: number | null; status: string | null; forma_pagamento_id: string | null }>(
      (from, to) => supabase.from('pagamentos_venda')
        .select('venda_id, valor, taxa, status, forma_pagamento_id')
        .gte('created_at', desde).order('id').range(from, to)),
    fetchAll<{ caixa_id: string; tipo: string; forma_pagamento: string | null; valor: number | null }>(
      (from, to) => supabase.from('movimentos_caixa')
        .select('caixa_id, tipo, forma_pagamento, valor')
        .gte('created_at', desde).order('id').range(from, to)),
    fetchAll<{ id: string; nome: string | null; tipo: string | null }>(
      (from, to) => supabase.from('formas_pagamento').select('id, nome, tipo').order('id').range(from, to)),
  ])
  const tipoDaForma = new Map(formas.map((f) => [f.id, (f.tipo || '').toLowerCase()]))

  // Produtos: só os que aparecem com estoque negativo (usados no achado de estoque).
  // Antes vinham os 8,2 mil produtos, 1000 por vez (9 idas ao banco em fila) para
  // montar três mapas consultados só nesses poucos ids. Mesmos números, 1 ida.
  const idsNegativos = [...new Set(estoque.map((e) => e.produto_id).filter(Boolean))]
  const produtos = idsNegativos.length
    ? await fetchAllIn<{ id: string; nome: string | null; permite_estoque_negativo: boolean | null; servico: boolean | null }>(
        idsNegativos,
        (chunk, from, to) => supabase.from('produtos')
          .select('id, nome, permite_estoque_negativo, servico')
          .in('id', chunk).order('id').range(from, to),
      )
    : []

  const out: Achado[] = []
  const idsPerdoados = new Set((perdoados ?? []).map((p) => p.id))
  const nome = (l: { pessoa_nome: string | null; descricao: string | null }) =>
    (l.pessoa_nome || l.descricao || 'sem nome').slice(0, 40)

  // ── Lançamentos ──────────────────────────────────────────────────────────
  out.push(achado('pago_sem_valor', 'Marcado como pago com "quanto foi pago" vazio',
    'Pago é pago: a conta usa o valor cheio quando o campo está vazio.',
    'Nada a corrigir na conta. Se quiser o dado limpo, preencher o campo — mas só com sua autorização.',
    'atencao',
    lancamentos.filter((l) => l.status === 'pago' && Number(l.valor_pago ?? 0) <= 0 && Number(l.valor ?? 0) > 0)
      .map((l) => ({ valor: Number(l.valor ?? 0), rotulo: nome(l) }))))

  out.push(achado('pago_sem_data', 'Marcado como pago sem data de pagamento',
    'Todo pagamento tem data.',
    'No fechamento do mês este lançamento não entra em nenhum mês.',
    'atencao',
    lancamentos.filter((l) => l.status === 'pago' && !l.data_pagamento)
      .map((l) => ({ valor: Number(l.valor ?? 0), rotulo: nome(l) }))))

  out.push(achado('nao_pago_com_data', 'Não está pago, mas tem data de pagamento',
    'Data de pagamento só existe em lançamento pago.',
    'Contradição: ou falta marcar pago, ou a data está sobrando.',
    'erro',
    // Só PENDENTE. `cancelado` com data de pagamento é o histórico de um pagamento
    // que foi desfeito (nota cancelada, duplicata anulada): o valor não entra em
    // conta nenhuma porque o status já o exclui, e a data é a prova do que houve.
    // Contar isso acusava como erro 5 linhas canceladas em novembro/dezembro.
    lancamentos.filter((l) => l.status === 'pendente' && !!l.data_pagamento)
      .map((l) => ({ valor: Number(l.valor ?? 0), rotulo: nome(l) }))))

  // Valor zero ou negativo tem DUAS exceções que são o padrão do próprio app, não
  // erro: nota zerada pelo abatimento fica com valor 0 E status 'cancelado'
  // (lib/abater-divida.ts), e crédito com fornecedor é uma linha de Mercadoria com
  // valor negativo. Sem separar isso, a conferência acusava a convenção do sistema
  // e escondia a anomalia de verdade: recebível "pago" com valor zero.
  out.push(achado('valor_zero', 'Lançamento com valor zero ou negativo',
    'Lançamento de dinheiro tem valor maior que zero — exceto nota quitada por abatimento, crédito de fornecedor e dívida perdoada por desconto.',
    'Linha sem valor não é dívida nem receita. Zerada E cancelada é o abatimento que quitou a nota; negativa em Mercadoria é crédito com o fornecedor; zero com desconto no histórico é dívida perdoada.',
    'erro',
    lancamentos.filter((l) => {
      const v = Number(l.valor ?? 0)
      if (v === 0) return l.status !== 'cancelado' && !idsPerdoados.has(l.id)
      if (v < 0) return !normalizarUsuario(l.categoria ?? '').includes('mercadoria')
      return false
    })
      .map((l) => ({ valor: 0, rotulo: nome(l) }))))

  out.push(achado('pago_maior', 'Pagou mais do que devia',
    'O pago não passa do valor combinado.',
    'Pode ser desconto não lançado ou digitação. Conferir um por um.',
    'atencao',
    // Só linha com valor POSITIVO. Crédito com fornecedor é linha de Mercadoria com valor
    // NEGATIVO ("Crédito de pagamento", "Crédito de PIX do cliente"): nela `pago 0 > valor
    // −418` é verdade e a regra acusava R$ 83.252,65 de alarme falso em 27/12/2026 — é a
    // convenção do app, não defeito (mesmo motivo já tratado na regra de valor zero).
    lancamentos.filter((l) => Number(l.valor ?? 0) > 0 && Number(l.valor_pago ?? 0) > Number(l.valor ?? 0) + 0.005)
      .map((l) => ({ valor: Number(l.valor_pago ?? 0) - Number(l.valor ?? 0), rotulo: nome(l) }))))

  out.push(achado('pagar_sem_loja', 'Conta a pagar sem loja definida',
    'Toda conta a pagar pertence a uma loja.',
    'Sem loja, não aparece no relatório de nenhuma loja.',
    'atencao',
    lancamentos.filter((l) => l.tipo === 'pagar' && !l.loja_id && l.status === 'pendente')
      .map((l) => ({ valor: faltaPagarOuReceber(l), rotulo: nome(l) }))))

  const lojaDoPerfil = new Map(perfis.filter((p) => p.nome && p.pdv_loja_id).map((p) => [p.nome as string, p.pdv_loja_id as string]))
  out.push(achado('funcionario_loja_trocada', 'Lançamento de funcionário na loja errada',
    'Lançamento de funcionário pertence à loja dele.',
    'O total geral está certo, mas a loja aparece sem o pagamento.',
    'atencao',
    lancamentos
      .filter((l) => l.pessoa_nome && l.loja_id && lojaDoPerfil.get(l.pessoa_nome) && lojaDoPerfil.get(l.pessoa_nome) !== l.loja_id)
      .map((l) => ({ valor: Number(l.valor ?? 0), rotulo: nome(l) }))))

  out.push(achado('nome_legado', 'Nome antigo "MOTOBOY" no lugar da pessoa',
    'Lançamento aponta para a pessoa cadastrada.',
    'Nome antigo não casa com o cadastro e quebra o filtro por pessoa.',
    'atencao',
    lancamentos.filter((l) => /motoboy/i.test(l.pessoa_nome ?? ''))
      .map((l) => ({ valor: Number(l.valor ?? 0), rotulo: nome(l) }))))

  out.push(achado('fiado_sem_cadastro', 'Fiado em aberto sem cliente cadastrado',
    'Dívida de cliente aponta para o cadastro do cliente.',
    'Sem cadastro não dá para cobrar nem juntar as notas do mesmo devedor.',
    'atencao',
    lancamentos
      .filter((l) => l.tipo === 'receber' && l.status === 'pendente' && !l.pessoa_id && faltaPagarOuReceber(l) > 0.01)
      .map((l) => ({ valor: faltaPagarOuReceber(l), rotulo: nome(l) }))))

  // ── Devoluções ───────────────────────────────────────────────────────────
  const devDinheiro = devolucoes.filter((d) => (d.tipo_credito || '').toLowerCase() === 'dinheiro')
  out.push(achado('devolucao_sem_caixa', 'Devolução em dinheiro sem caixa registrado',
    'Dinheiro que sai da gaveta tem que estar escrito na gaveta.',
    'Sem movimento de caixa, o fechamento do dia acusa sobra.',
    'erro',
    devDinheiro.filter((d) => !d.caixa_id)
      .map((d) => ({ valor: Number(d.valor_total ?? 0), rotulo: (d.pessoa_nome || d.id).slice(0, 40) }))))

  const vendaPagaEmDinheiro = new Set(
    pagamentos
      .filter((p) => p.status === 'pago' && tipoDaForma.get(p.forma_pagamento_id ?? '') === 'dinheiro')
      .map((p) => p.venda_id),
  )
  // FIADO QUE O CLIENTE PAGOU EM DINHEIRO também é dinheiro que entrou pela gaveta —
  // e a quitação mora na linha A Receber, não em `pagamentos_venda` (que continua
  // dizendo "fiado"). Sem esta parte a regra acusava devolução legítima: venda no
  // fiado paga em dinheiro de manhã e devolvida em dinheiro à tarde (dois casos em
  // 30/12/2026, venda #22060 e #22222). É a mesma régua que a tela de Devoluções já
  // usa para deixar passar a devolução (REGRA 7 de app/painel/devolucoes/actions.ts).
  const fiadoPagoEmDinheiro = new Set(
    lancamentos
      .filter((l) => l.tipo === 'receber' && l.status === 'pago' && l.venda_id
        && (ehDinheiro({ tipo: '', valor: 0, forma_pagamento: l.forma_pagamento })
          || (l.historico_pagamentos ?? []).some((h) => ehDinheiro({ tipo: '', valor: 0, forma_pagamento: h.forma ?? null }))))
      .map((l) => l.venda_id as string),
  )
  out.push(achado('devolucao_dinheiro_sem_dinheiro', 'Devolução em dinheiro de venda que não foi paga em dinheiro',
    'A devolução sai pela mesma forma que entrou.',
    'É o padrão de erro que mais tira dinheiro da gaveta sem venda correspondente.',
    'erro',
    devDinheiro
      .filter((d) => d.venda_id && !vendaPagaEmDinheiro.has(d.venda_id) && !fiadoPagoEmDinheiro.has(d.venda_id))
      .map((d) => ({ valor: Number(d.valor_total ?? 0), rotulo: (d.pessoa_nome || d.id).slice(0, 40) }))))

  // ── Vendas × pagamentos ──────────────────────────────────────────────────
  // A conta é `valor + taxa`: a taxa da máquina é cobrada DO CLIENTE junto com o
  // produto (o total da venda é o que ele passou no cartão), e o app guarda o
  // preço do produto em `valor` e a taxa em `taxa` (lib/saldos-contas.ts explica).
  // Somar só `valor` acusava toda venda no cartão como "dinheiro sem registro":
  // em 12/11/2026 eram 16 vendas e 39,78 em novembro — diferença que era
  // exatamente 3% no débito e 5% no crédito. Com a taxa, o banco inteiro fecha.
  const somaPag = new Map<string, number>()
  for (const p of pagamentos) somaPag.set(p.venda_id, (somaPag.get(p.venda_id) ?? 0) + Number(p.valor ?? 0) + Number(p.taxa ?? 0))
  out.push(achado('venda_total_diferente', 'Venda cujo total não bate com a soma dos pagamentos',
    'O que a venda diz que foi pago e o que os pagamentos dizem têm que bater (preço + taxa da máquina).',
    'Diferença de centavo é arredondamento; diferença grande é dinheiro sem registro.',
    'erro',
    vendas
      .filter((v) => v.status === 'concluida' && Math.abs(Number(v.total ?? 0) - (somaPag.get(v.id) ?? 0)) > 0.01)
      .map((v) => ({ valor: Math.abs(Number(v.total ?? 0) - (somaPag.get(v.id) ?? 0)), rotulo: 'venda ' + (v.numero ?? v.id).toString().slice(0, 12) }))))

  // ── Caixa ────────────────────────────────────────────────────────────────
  const movPorCaixa = new Map<string, typeof movimentos>()
  for (const m of movimentos) {
    const lista = movPorCaixa.get(m.caixa_id) ?? []
    lista.push(m)
    movPorCaixa.set(m.caixa_id, lista)
  }
  out.push(achado('caixa_contagem_diferente', 'Fechamento de caixa diferente do que entrou e saiu',
    'Contagem = abertura + recebimentos + reforços − retiradas − devoluções (só dinheiro).',
    'É sobra ou falta de dinheiro na gaveta: ou não foi registrado, ou a contagem está errada.',
    'atencao',
    caixas
      .filter((c) => c.status === 'fechado' && c.valor_fechamento != null)
      .map((c) => {
        const saldo = dinheiroNaGaveta(Number(c.valor_abertura ?? 0), movPorCaixa.get(c.id) ?? [])
        return { valor: Math.abs(Number(c.valor_fechamento) - saldo), rotulo: 'caixa ' + c.id.slice(0, 8) }
      })
      .filter((i) => i.valor > 0.01)))

  // ── Estoque ──────────────────────────────────────────────────────────────
  const nomeProduto = new Map(produtos.map((p) => [p.id, p.nome ?? p.id]))
  const permiteNegativo = new Map(produtos.map((p) => [p.id, !!p.permite_estoque_negativo]))
  const ehServico = new Map(produtos.map((p) => [p.id, !!p.servico]))
  out.push(achado('estoque_negativo', 'Produto com estoque negativo',
    'Estoque não fica abaixo de zero, salvo produto marcado para permitir.',
    'Significa saída sem entrada registrada. Sua contagem física é que manda.',
    'atencao',
    estoque
      .filter((e) => Number(e.quantidade ?? 0) < 0 && !permiteNegativo.get(e.produto_id) && !ehServico.get(e.produto_id))
      .map((e) => ({ valor: Math.abs(Number(e.quantidade ?? 0)), rotulo: nomeProduto.get(e.produto_id) ?? e.produto_id }))))

  // ── Devolução: reembolso nasceu "pago" sem dizer quanto foi pago ──────────
  // A função registrar_devolucao grava status pago e a data, mas não grava valor_pago.
  // A conta do dinheiro sabe compensar (pagoReal), mas o campo fica torto e some dos
  // relatórios que leem valor_pago cru.
  out.push(achado('devolucao_sem_valor_pago', 'Devolução paga com "quanto foi pago" vazio',
    'Reembolso pago tem valor pago registrado.',
    'A conta usa o valor cheio, então o total não está errado. O conserto definitivo é na função do banco (registrar_devolucao).',
    'atencao',
    lancamentos
      .filter((l) => l.status === 'pago' && Number(l.valor_pago ?? 0) <= 0 && Number(l.valor ?? 0) > 0
        && ((l as { categoria?: string | null }).categoria || '').toLowerCase().includes('devolu'))
      .map((l) => ({ valor: Number(l.valor ?? 0), rotulo: nome(l) }))))

  // ── Fiado que existe na venda mas não virou nota no financeiro ────────────
  // LIMITADO DE PROPÓSITO: cruzar todas as parcelas pendentes com as notas em JS
  // deixava a tela lenta (chegou a estourar o tempo). Aqui só olhamos as primeiras
  // 500 parcelas da janela — serve de amostra e mantém a tela rápida.
  // ponytail: se um dia precisar do total exato, fazer por SQL (count + not exists).
  const AMOSTRA = 500
  const janelaVenda = vendas.filter((v) => (v.status as string) !== 'cancelada')
  const vendaPorId = new Map(janelaVenda.map((v) => [v.id as string, v]))
  const idsComNota = new Set(lancamentos.map((l) => (l as { venda_id?: string | null }).venda_id).filter(Boolean) as string[])
  const semNota = pagamentos
    .filter((p) => (p.status as string) === 'pendente')
    .slice(0, AMOSTRA)
    .filter((p) => vendaPorId.has(p.venda_id as string) && !idsComNota.has(p.venda_id as string))
  out.push(achado('venda_fiada_sem_nota', 'Venda fiada sem conta a receber no financeiro (amostra)',
    'Toda venda no fiado tem que virar conta a receber.',
    'A tela de Fiados mostra só as contas; o que está aqui não aparece para cobrança. Herança da importação do SIGE — tratar depois da virada.',
    'atencao',
    semNota.map((p) => ({ valor: 0, rotulo: 'venda #' + ((vendaPorId.get(p.venda_id as string)?.numero as number | null) ?? '?') }))))

  // ── Duplicata: mesma pessoa, mesmo valor, mesmo vencimento ───────────────
  const grupos = new Map<string, { valor: number; qtd: number }>()
  for (const l of lancamentos) {
    if (l.status === 'cancelado') continue
    const chave = [l.tipo, (l as { pessoa_nome?: string | null }).pessoa_nome ?? '', l.valor ?? 0, l.data_vencimento ?? ''].join('|')
    const atual = grupos.get(chave) ?? { valor: Number(l.valor ?? 0), qtd: 0 }
    atual.qtd += 1
    grupos.set(chave, atual)
  }
  const sobras = [...grupos.entries()].filter(([, g]) => g.qtd > 1)
  out.push(achado('duplicata_suspeita', 'Mesmo valor, mesma pessoa e mesmo vencimento',
    'Duas linhas iguais no mesmo dia são duplicata ou parcelamento.',
    'Se for parcelamento, é legítimo (ex.: 3 notas de R$ 64,40 da mesma venda). Se for duplicata, cancele uma.',
    'atencao',
    sobras.map(([chave, g]) => ({ valor: g.valor * (g.qtd - 1), rotulo: chave.split('|')[1] + ' (' + g.qtd + 'x)' }))))

  // ── Invenção no financeiro: forma de pagamento fora do cadastro ───────────
  // `lancamentos.forma_pagamento` é texto livre. Em set-nov/2026 apareceram 21
  // grafias ('cartao_debito', 'crédito ton', 'recarga de cartão pré-pago', 'outros').
  // Desde 25/11 o formulário só aceita o cadastro (lib/validacao-lancamento.ts);
  // esta regra mostra o que escapou por outro caminho.
  const FORMAS_ESPECIAIS = new Set([
    'dinheiro', 'vale crédito', 'vale credito', 'desconto', 'troca', 'crédito loja (fiado)',
    'pix do cliente ao fornecedor', 'fora_do_app', 'fora do app (whatsapp)', 'estorno fora do app',
  ])
  const formasCadastradas = new Set((formas ?? []).map((f) => String((f as { nome?: string }).nome ?? '').trim().toLowerCase()))
  const formaInvalida = (l: Lancamento) =>
    !!l.forma_pagamento && !formasCadastradas.has(l.forma_pagamento.trim().toLowerCase()) && !FORMAS_ESPECIAIS.has(l.forma_pagamento.trim().toLowerCase())
  out.push(achado('forma_fora_do_cadastro', 'Forma de pagamento que não existe no cadastro',
    'A forma de pagamento tem que ser uma do cadastro (Dinheiro, PIX, Débito/Crédito, Vale Crédito…).',
    'Forma inventada não diz de onde o dinheiro saiu. Corrija na linha do Financeiro escolhendo a forma real.',
    'atencao',
    lancamentos.filter(formaInvalida).map((l) => ({ valor: Number(l.valor ?? 0), rotulo: nome(l) + ' · ' + (l.forma_pagamento ?? '') }))))

  // ── Invenção no financeiro: linha paga sem dizer de onde saiu o dinheiro ──
  // Olha só as linhas NASCIDAS nas últimas 48h: é o que a trava nova deveria ter
  // barrado. As antigas são dívida histórica e já aparecem em outras regras.
  const CATEGORIAS_SEM_DINHEIRO = new Set([
    'uso interno', 'perda', 'perda de troca', 'vale crédito usado', 'desconto concedido', 'perda com fiado',
  ])
  const corte48h = new Date(Date.now() - 48 * 3600_000).toISOString()
  out.push(achado('pago_sem_origem', 'Pagamento registrado sem dizer de onde saiu o dinheiro (novas linhas)',
    'Linha paga que sai de conta precisa ter a conta; se saiu da gaveta, a forma tem que ser Dinheiro.',
    'Sem isso o valor não baixa em conta nenhuma e o saldo do banco fica inflado. Corrija em Financeiro -> editar (escolher a conta).',
    'erro',
    lancamentos
      .filter((l) => l.status === 'pago' && l.tipo === 'pagar' && !l.conta_id
        && !FORMAS_ESPECIAIS.has((l.forma_pagamento ?? '').trim().toLowerCase())
        // Uso interno, perda e desconto NÃO são saída de dinheiro: são peça saindo do
        // estoque (baixa por movimentar_estoque) ou dívida perdoada. Nascem sem conta e
        // sem forma de propósito — acusar isso enchia a regra de falso positivo.
        && !CATEGORIAS_SEM_DINHEIRO.has(((l as { categoria?: string | null }).categoria ?? '').trim().toLowerCase())
        // COMPENSAÇÃO é dívida que se anula, não dinheiro saindo: nasce sem conta e
        // sem banco de propósito (`lib/conta-da-forma.ts`). Acusar isso era a regra
        // brigando com a convenção do app — caso do frete de 190,00 do entregador.
        && !ehCompensacao(l.forma_pagamento)
        && (l.created_at ?? '') >= corte48h)
      .map((l) => ({ valor: Number(l.valor ?? 0), rotulo: nome(l) }))))

  return out
}

export function resumo(achados: Achado[]) {
  return {
    erros: achados.filter((a) => a.gravidade === 'erro').length,
    atencoes: achados.filter((a) => a.gravidade === 'atencao').length,
    ok: achados.filter((a) => a.gravidade === 'ok').length,
    total: achados.length,
  }
}

export { formatBRL }
