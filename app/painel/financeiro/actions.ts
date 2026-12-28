'use server'

import crypto from 'node:crypto'
import { createServiceClient, requirePermissao } from '@/lib/supabase/server'
import { lojasDoUsuario } from '@/lib/lojas-usuario'
import { logAtividade } from '@/lib/log-atividade'
import { registrarNoCaixa, retirarDoCaixa, lojaDoLancamento } from '@/lib/caixa'
import { contaDaForma } from '@/lib/conta-da-forma'
import { ehCompensacao } from '@/lib/formas-pagamento'
import { validarEntradaLancamento, ehCategoriaAceita, erroCategoriaSoReceita } from '@/lib/validacao-lancamento'
import { abaterNaDivida } from '@/lib/abater-divida'
import { lerPixDoDia, conflitoPixDoDia } from '@/lib/pix-do-dia-bot'
import { planejarEstornoNota } from '@/lib/estorno-abatimento'
import { pessoaIdPorNome } from '@/lib/pessoa-por-nome'
import { inicioDoMes, fimDoMes, salarioJaCoberto } from '@/lib/folha'
import { vinculoEncerrado } from '@/lib/vinculo'
import { travarSeMesFechado } from '@/lib/fechamento'
import { formatBRL, hojeSP } from '@/lib/utils'
import { SETORES } from '@/lib/financeiro-setores'
import { ehCompraDeMercadoria } from '@/lib/financeiro-setores'
import { acharPagamentoDuplicado, textoDuplicidade } from '@/lib/pagamento-duplicado'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'

// soma N meses a uma data YYYY-MM-DD (mantém o dia; ajusta pra fim do mês curto)
function somaMeses(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  const base = new Date(y, m - 1 + n, 1)
  const ultimoDia = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate()
  base.setDate(Math.min(d, ultimoDia))
  return base.toISOString().slice(0, 10)
}

// Comprovante de pagamento (Pix) — imagem pro bucket privado `pagamentos`.
// Mesmo padrão do lembretes/actions.ts: extensão vem do content-type, não do nome.
const EXT_COMPROVANTE: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif',
}

export async function criarLancamento(formData: FormData) {
  // Criar lançamento solto é o único caminho que inventa dinheiro no app: exige
  // permissão própria ('financeiro_lancar', em Cargos/Usuários), além do módulo.
  const usuario = await requirePermissao('financeiro_lancar')
  const supabase = await createServiceClient()
  const quitado = formData.getAll('quitado').includes('1')
  // Math.max(0, ...): campo de dinheiro mascarado não digita negativo pela UI normal,
  // mas o valor real vem de input escondido -- sem essa trava dava pra forçar um
  // lançamento negativo (confirmado em teste 25/08, mesmo buraco achado em produtos).
  const valorTotal = Math.max(0, parseFloat((formData.get('valor') as string) || '0'))
  const hoje = hojeSP()
  const descricao = formData.get('descricao') as string
  const tipo = formData.get('tipo') as string
  // Valor zero não vira lançamento: criava linha de R$ 0,00 na lista de A Pagar
  // (achado no QA de 05/11 — o formulário deixa salvar com o campo vazio).
  if (!(valorTotal > 0)) {
    redirect(`/painel/financeiro/novo?tipo=${tipo === 'receber' ? 'receber' : 'pagar'}&erro=${encodeURIComponent('Digite o valor do lançamento.')}`)
  }
  const competencia = (formData.get('data_competencia') as string) || null
  const vencimento = (formData.get('data_vencimento') as string) || hoje
  const contaId = (formData.get('conta_id') as string) || null
  const lojaId = (formData.get('loja_id') as string) || null

  const repeticao = (formData.get('repeticao') as string) || 'nao'
  const n = Math.max(1, Math.min(60, parseInt((formData.get('repeticoes') as string) || '1', 10) || 1))
  const vezes = repeticao === 'nao' ? 1 : n
  // parcelar divide o valor; mensal repete o mesmo
  const valorParcela = repeticao === 'parcelar' ? Math.round((valorTotal / vezes) * 100) / 100 : valorTotal

  // Trava de mês fechado: não deixa criar lançamento com vencimento num mês já
  // fechado (backdate mudaria o resultado do passado auditado).
  const erroTravaCriar = await travarSeMesFechado(supabase, vencimento, 'criar lançamento')
  if (erroTravaCriar) redirect(`/painel/financeiro/novo?erro=${encodeURIComponent(erroTravaCriar)}`)

  // PAGAMENTO QUE NASCE QUITADO PRECISA DIZER DE ONDE SAIU O DINHEIRO.
  // Sem conta, o lançamento fica pago e nenhum saldo se mexe: foi assim que 31.414,50
  // de mercadoria pago em PIX em novembro ficou sem origem rastreável. O caso "foi o
  // CLIENTE que pagou o fornecedor" é caminho separado — bloco "PIX do dia" do
  // fechamento de caixa, que grava a forma "PIX do cliente ao fornecedor" e não mexe
  // em conta nenhuma, porque essa chave não existe no extrato da loja.
  const contaDoPrimeiro = quitado && tipo === 'pagar' && !contaId
    ? await contaDaForma(supabase, (formData.get('forma_pagamento') as string) || null, lojaId)
    : contaId

  // PORTEIRO (25/11/2026): o formulário aceitava qualquer palavra como categoria e
  // como forma de pagamento, e "quitado" gravava pago com qualquer conta. Foi assim
  // que `FONE QUE VITÃO PEGOU NA LOJA` virou despesa de R$ 49,00 debitada da conta
  // Teresópolis por uma peça que saiu da loja. A régua está em
  // lib/validacao-lancamento.ts (e o banco repete no trigger de categoria).
  {
    const { data: formasAtivas } = await supabase.from('formas_pagamento').select('nome').eq('ativo', true)
    const checagem = validarEntradaLancamento({
      categoria: (formData.get('categoria') as string) || null,
      forma: (formData.get('forma_pagamento') as string) || null,
      tipo,
      quitado,
      contaId: contaId ?? contaDoPrimeiro ?? null,
      formasValidas: (formasAtivas ?? []).map((f) => f.nome as string),
      // Trava da devolução digitada à mão: o formulário não tem campo de devolução,
      // então só passa quem JÁ nasceu ligado a uma (as linhas do fluxo de Devoluções
      // não passam por aqui; as criadas na mão nunca têm vínculo).
      descricao: descricao ?? ((formData.get('descricao') as string) || null),
      devolucaoId: (formData.get('devolucao_id') as string) || null,
    })
    if (!checagem.ok) {
      redirect(`/painel/financeiro/novo?tipo=${tipo === 'receber' ? 'receber' : 'pagar'}&erro=${encodeURIComponent(checagem.erro)}`)
    }
  }

  // Pagamento de mercadoria nascendo QUITADO: a nota do fornecedor tem que encolher
  // (senão a dívida fica maior que a planilha, que foi o caso dos R$ 11.642,29 da H2O).
  // A validação vem ANTES do insert de propósito: recusar depois de gravar deixaria a
  // linha paga no banco sem baixa nenhuma — o operador corrige e o rastro fica torto.
  const nomePessoa = (formData.get('pessoa_nome') as string) || null
  const categoriaInformada = (formData.get('categoria') as string) || null
  const ehBaixaDeMercadoria = quitado && tipo === 'pagar'
    && !/COMPRA MERCADORIA/i.test(descricao ?? '')
    && ehCompraDeMercadoria(categoriaInformada)
  if (ehBaixaDeMercadoria && !nomePessoa) {
    redirect(`/painel/financeiro/novo?erro=${encodeURIComponent('Pagamento de mercadoria sem fornecedor: escolha o fornecedor para a dívida ser abatida na nota dele.')}`)
  }
  const pessoaId = ehBaixaDeMercadoria ? await pessoaIdPorNome(supabase, nomePessoa) : null
  // Cadastro obrigatório (regra do dono, 28/11/2026): pagamento de mercadoria só existe
  // ligado a uma ficha. Sem `pessoa_id` o valor não abate nota nenhuma e vira crédito
  // solto — foi assim que "h2o" minúsculo criou R$ 609,60 de dinheiro fantasma em 27/11.
  // Recusar ANTES do insert: gravar e recusar depois deixaria a linha paga no banco.
  if (ehBaixaDeMercadoria && !pessoaId) {
    redirect(`/painel/financeiro/novo?tipo=pagar&erro=${encodeURIComponent(
      `Fornecedor "${nomePessoa}" não tem cadastro. Cadastre primeiro: sem a ficha o pagamento não abate a nota e o valor vira crédito solto.`
    )}`)
  }

  // PAGAMENTO DUPLICADO: em 26/12/2026 dois operadores lançaram o mesmo lote de
  // comprovantes (H2O R$ 854,00 e INOVA R$ 32,00, R$ 886,00 a mais no dia) e cada
  // linha abateu a nota de novo. Antes de gravar pagamento que já nasce quitado, o
  // porteiro procura a linha gêmea do mesmo dia (mesmo fornecedor, valor e categoria).
  // Achou e a pessoa não confirmou → volta para a tela; confirmou, passa.
  if (quitado && tipo === 'pagar' && !formData.getAll('confirmo_duplicado').includes('1')) {
    const diaSP = (d: string | null | undefined) =>
      d ? new Date(d).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }) : null
    const { data: doDia } = await supabase
      .from('lancamentos')
      .select('id, valor, status, categoria, pessoa_nome, pessoa_id, data_pagamento, created_at')
      .eq('tipo', 'pagar').eq('status', 'pago')
      .gte('data_pagamento', new Date(Date.now() - 36 * 60 * 60 * 1000).toISOString())
      .order('id')
    const existentes = ((doDia ?? []) as { id: string; valor: number | null; status: string | null; categoria: string | null; pessoa_nome: string | null; pessoa_id?: string | null; data_pagamento?: string | null; created_at?: string | null }[])
      .map((e) => ({ ...e, data_pagamento: diaSP(e.data_pagamento) ?? diaSP(e.created_at) }))
    const duplicado = acharPagamentoDuplicado({
      valor: valorTotal, categoria: categoriaInformada, pessoaNome: nomePessoa, pessoaId, dia: hoje, existentes,
    })
    if (duplicado) {
      redirect(`/painel/financeiro/novo?tipo=pagar&erro=${encodeURIComponent(textoDuplicidade(duplicado, valorTotal))}`)
    }
  }

  const linhas = Array.from({ length: vezes }, (_, i) => ({
    id: crypto.randomUUID(),
    descricao: vezes > 1 ? `${descricao} (${i + 1}/${vezes})` : descricao,
    valor: repeticao === 'parcelar' && i === vezes - 1 ? Math.round((valorTotal - valorParcela * (vezes - 1)) * 100) / 100 : valorParcela,
    tipo,
    categoria: categoriaInformada,
    subcategoria: (formData.get('subcategoria') as string) || null,
    data_competencia: competencia,
    data_vencimento: i === 0 ? vencimento : somaMeses(vencimento, i),
    forma_pagamento: (formData.get('forma_pagamento') as string) || null,
    pessoa_nome: nomePessoa,
    // cadastro ligado quando existe: as regras de abatimento filtram por id
    pessoa_id: i === 0 ? pessoaId : null,
    conta_id: i === 0 ? contaDoPrimeiro : contaId,
    loja_id: lojaId,
    // só a 1ª pode nascer quitada; as futuras ficam pendentes
    status: quitado && i === 0 ? 'pago' : 'pendente',
    data_pagamento: quitado && i === 0 ? new Date().toISOString() : null,
    valor_pago: quitado && i === 0 ? valorParcela : 0,
    criado_por: i === 0 ? usuario.id : null,
    updated_at: new Date().toISOString(),
  }))
  const { error } = await supabase.from('lancamentos').insert(linhas)
  // redirect (não throw): mesmo motivo do editarLancamento — throw num <form
  // action> sem error boundary derruba a tela inteira.
  if (error) redirect(`/painel/financeiro/novo?erro=${encodeURIComponent(error.message)}`)
  // Receber já quitado ao criar: o dinheiro precisa cair na gaveta, igual ao
  // botão "Pago". (pagar quitado em dinheiro TAMBÉM mexe na gaveta, logo abaixo —
  // a saída precisa de movimento para o fechamento saber o destino.)
  if (quitado && tipo === 'receber') {
    await registrarNoCaixa(
      supabase,
      lojaId,
      Math.round(valorParcela * 100) / 100,
      (formData.get('forma_pagamento') as string) || '',
      `Recebido — ${descricao}`,
      linhas[0].id,
      'financeiro',
    )
  }

  // PAGAMENTO QUE NASCE QUITADO TAMBÉM ABATE A NOTA DO FORNECEDOR.
  // Antes, criar a linha com "quitado" gravava pago e deixava a nota cheia: o dinheiro
  // aparecia no "já pago" e a dívida do fornecedor continuava igual — foi o que pôs
  // R$ 11.642,29 de diferença na H2O em 17/11/2026 (dois pagamentos lançados quitados
  // por este formulário). A régua é a mesma do botão "Pago" (`marcarPago`): encolhe a
  // nota mais antiga em aberto. A própria nota fica de fora — marcar a nota como paga
  // já a tira do pendente, abater de novo contaria duas vezes.
  if (ehBaixaDeMercadoria) {
    const r = await abaterNaDivida(
      supabase,
      nomePessoa as string,
      lojaId,
      Math.round(valorParcela * 100) / 100,
      `Crédito de pagamento — ${descricao}`,
      'pagamento',
      pessoaId,
      linhas[0].id,
    )
    // Falha aqui não desfaz o pagamento (o dinheiro saiu de verdade). Avisa em vez de
    // deixar a dívida errada em silêncio.
    if (!r.ok) {
      redirect(`/painel/financeiro?erro=${encodeURIComponent('Pagamento registrado, mas a baixa na nota do fornecedor não foi aplicada: ' + (r.erro ?? 'erro desconhecido'))}`)
    }
  }

  // PAGAR QUITADO EM DINHEIRO SAI DA GAVETA — mesma régua do botão "Pago".
  // Antes esta ligação só existia no "Pago": quem lançava a despesa com "quitado"
  // fazia o dinheiro sair da gaveta sem movimento e o fechamento travava com
  // "Saíram R$ X do caixa sem destino" (Teresópolis 17/11, Petrópolis 18/11).
  // Só vale quando o lançamento NÃO tem conta: com conta (Cofre, banco) o dinheiro
  // saiu da CONTA e o saldo dela já diminui — mexer na gaveta seria contar a saída
  // duas vezes (foi o que puxou o esperado do caixa de petrópolis em 19/11).
  const formaQuitada = (formData.get('forma_pagamento') as string) || ''
  if (quitado && tipo === 'pagar' && !contaDoPrimeiro && formaQuitada.trim().toLowerCase().includes('dinheiro')) {
    const ret = await retirarDoCaixa(
      supabase,
      lojaId,
      Math.round(valorParcela * 100) / 100,
      `Pagamento em dinheiro — ${descricao}`,
      linhas[0].id,
      'financeiro',
    )
    // Gaveta sem saldo: avisa em vez de deixar a gaveta negativa no fechamento
    // (dinheiro de envelope/cofre não passa por ela). O pagamento já está gravado.
    if (!ret.ok && ret.erro && ret.erro.startsWith('A gaveta tem')) {
      redirect(`/painel/financeiro?erro=${encodeURIComponent('Pagamento registrado, mas a saída da gaveta não foi registrada: ' + ret.erro)}`)
    }
  }

  revalidatePath('/painel/financeiro')
  redirect('/painel/financeiro')
}

export async function editarLancamento(id: string, formData: FormData) {
  await requirePermissao('financeiro_lancar')
  const supabase = await createServiceClient()
  // Trava de mês fechado: não deixa editar um lançamento que mora (ou que vai
  // morar) num mês já fechado — mudaria o resultado do passado auditado.
  const vencimentoNovo = (formData.get('data_vencimento') as string) || null
  const { data: atual } = await supabase.from('lancamentos').select('data_vencimento, valor, tipo, status, categoria').eq('id', id).maybeSingle()
  const vencimentoAtual = (atual as { data_vencimento?: string | null } | null)?.data_vencimento?.slice(0, 10) ?? null
  const erroTrava = (await travarSeMesFechado(supabase, vencimentoNovo, 'editar este lançamento'))
    ?? (await travarSeMesFechado(supabase, vencimentoAtual, 'editar este lançamento'))
  if (erroTrava) redirect(`/painel/financeiro/${id}/editar?erro=${encodeURIComponent(erroTrava)}`)

  const valorEditado = Math.max(0, parseFloat((formData.get('valor') as string) || '0'))
  // mesma trava do criar: editar para 0,00 não faz sentido e suja o A Pagar
  if (!(valorEditado > 0)) {
    redirect(`/painel/financeiro/${id}/editar?erro=${encodeURIComponent('Digite o valor do lançamento.')}`)
  }
  // Lançamento já pago: não deixa mudar valor/tipo — o valor_pago e o movimento
  // de caixa já foram gravados; mexer aqui deixaria o saldo devedor errado.
  const st = atual as { status?: string; valor?: number; tipo?: string } | null
  if (st?.status === 'pago' && (Math.abs(valorEditado - Number(st.valor ?? 0)) > 0.001 || (formData.get('tipo') as string) !== st.tipo)) {
    redirect(`/painel/financeiro/${id}/editar?erro=${encodeURIComponent('Este lançamento já está pago. Para mudar valor ou tipo, desfaça o pagamento primeiro.')}`)
  }
  // Categoria alterada na edição também passa pelo porteiro: mantém a linha como
  // está (grafia antiga inclusive) e só recusa categoria inventada nova.
  const categoriaNova = ((formData.get('categoria') as string) || '').trim()
  const categoriaAntes = ((atual as { categoria?: string | null } | null)?.categoria ?? '').trim()
  const tipoNovo = (formData.get('tipo') as string) || ''
  if (categoriaNova.toLowerCase() !== categoriaAntes.toLowerCase() && !ehCategoriaAceita(categoriaNova)) {
    redirect(`/painel/financeiro/${id}/editar?erro=${encodeURIComponent(
      categoriaNova
        ? `A categoria "${categoriaNova}" não existe na lista do financeiro. Escolha uma das opções.`
        : 'Escolha a categoria do lançamento.',
    )}`)
  }
  // E a categoria de venda não pode ser regravada numa conta a pagar: foi por edição
  // livre que "Vendas" continuava disponível como despesa (caso do WF CELL).
  const erroReceita = erroCategoriaSoReceita(categoriaNova, tipoNovo, categoriaAntes)
  if (erroReceita) redirect(`/painel/financeiro/${id}/editar?erro=${encodeURIComponent(erroReceita)}`)

  const { error } = await supabase.from('lancamentos').update({
    descricao: formData.get('descricao') as string,
    valor: valorEditado,
    tipo: tipoNovo,
    data_competencia: (formData.get('data_competencia') as string) || null,
    data_vencimento: (formData.get('data_vencimento') as string) || null,
    forma_pagamento: (formData.get('forma_pagamento') as string) || null,
    pessoa_nome: (formData.get('pessoa_nome') as string) || null,
    categoria: (formData.get('categoria') as string) || null,
    subcategoria: (formData.get('subcategoria') as string) || null,
    conta_id: (formData.get('conta_id') as string) || null,
    updated_at: new Date().toISOString(),
  }).eq('id', id)
  // redirect (não throw): um erro lançado num <form action={...}> sem error
  // boundary derruba a página inteira pra tela genérica "This page couldn't
  // load" — a mensagem nunca chegava a aparecer (mesmo achado de produtos,
  // 26/08).
  if (error) redirect(`/painel/financeiro/${id}/editar?erro=${encodeURIComponent(error.message)}`)
  revalidatePath('/painel/financeiro')
  redirect('/painel/financeiro')
}

export async function marcarPago(id: string, formData?: FormData) {
  const usuario = await requirePermissao('financeiro')
  const supabase = await createServiceClient()
  // De onde a baixa foi acionada: o Financeiro manda para a própria tela; o
  // painel financeiro passa `_voltar` e recebe o usuário de volta com a mensagem.
  const destino = ((formData?.get('_voltar') as string) ?? '').trim() || '/painel/financeiro'
  // Quem chamou pode voltar com filtros na URL (`_voltar` com query) — os redirects
  // emendam com & quando já existe '?'. Sem isso a URL viraria `?busca=x?erro=` e o
  // aviso sumia; foi o que fez a baixa parecer "não gravada" em 28/11/2026.
  const com = (chave: 'msg' | 'erro', v: string) =>
    `${destino}${destino.includes('?') ? '&' : '?'}${chave}=${encodeURIComponent(v)}`
  const { data: antes, error: erroAntes } = await supabase
    .from('lancamentos')
    .select('valor, valor_pago, forma_pagamento, pessoa_nome, tipo, data_vencimento, conta_id, loja_id, descricao, categoria')
    .eq('id', id)
    .maybeSingle()
  // Sem essa checagem, uma falha na consulta virava "antes = undefined" e o
  // valor pago descia pra 0 silenciosamente — o lançamento saía da cobrança
  // como se tivesse sido pago, mas nada entrava na gaveta.
  // redirect (não throw): marcarPago é chamado por um <form action={...}> sem
  // error boundary (financeiro/page.tsx) — throw derruba a tela inteira.
  if (erroAntes) redirect(com('erro', erroAntes.message))

  // Trava de mês fechado: não marca pago (nem desfaz) lançamento de mês já fechado —
  // baixar uma despesa antiga mudaria o resultado do passado auditado.
  const erroTrava = await travarSeMesFechado(supabase, (antes as { data_vencimento?: string | null } | null)?.data_vencimento?.slice(0, 10) ?? null, 'marcar este lançamento como pago')
  if (erroTrava) redirect(com('erro', erroTrava))

  // COMO foi pago — vem do select ao lado do botão "Pago".
  // Antes isto assumia 'Dinheiro' quando o lançamento não tinha forma, e fiado
  // criado pela venda nasce SEM forma (finalizar_venda não grava forma_pagamento).
  // Enquanto o recebimento só aparecia numa lista, o chute passava despercebido;
  // com ele entrando no ESPERADO do fechamento de caixa, um fiado quitado por PIX
  // passa a ser cobrado como cédula que deveria estar na gaveta — falta falsa,
  // culpando quem fez certo. Não dá pra adivinhar: sem forma, recusa e explica.
  // Mesmo princípio do lib/caixa.ts, que se recusa a chutar a loja.
  const formaInformada = ((formData?.get('forma_pagamento') as string) ?? '').trim()
  const forma = formaInformada || (antes?.forma_pagamento ?? '')
  if (!forma) {
    redirect(com('erro', 'Escolha a forma de pagamento (dinheiro ou banco/pix) antes de marcar como pago.'))
  }

  // Comprovante do Pix (opcional) — vai pro bucket privado `pagamentos`, caminho
  // gravado no lançamento e aberto depois por URL assinada na listagem.
  let comprovanteUrl: string | null = null
  const comprovante = (formData?.get('comprovante') as File | null) ?? null
  if (comprovante && comprovante.size > 0) {
    if (comprovante.size > 10 * 1024 * 1024) {
      redirect(`${destino}?erro=${encodeURIComponent('Comprovante muito grande (máximo 10 MB).')}`)
    }
    const ext = EXT_COMPROVANTE[comprovante.type]
    if (!ext) redirect(`${destino}?erro=${encodeURIComponent('Comprovante deve ser imagem (JPG, PNG, WEBP ou GIF).')}`)
    const path = `lancamentos/${id}/${hojeSP()}.${ext}`
    const buffer = Buffer.from(await comprovante.arrayBuffer())
    const { error: upErr } = await supabase.storage.from('pagamentos').upload(path, buffer, {
      contentType: comprovante.type,
      upsert: true,
    })
    if (upErr) redirect(`${destino}?erro=${encodeURIComponent(upErr.message)}`)
    comprovanteUrl = path
  }

  // CONTA DA BAIXA (pagar E receber): pagamento a fornecedor feito com PIX do
  // cliente não descontava de conta nenhuma, então o PagBank ficava cheio de
  // dinheiro que nunca passou por lá (achado no dia 03/11 de Petrópolis: 8.096,23
  // de PIX creditados no banco e só 2.184,00 que realmente entraram). Se o
  // lançamento não tem conta, resolve pela FORMA: PIX → banco (PagBank) ·
  // dinheiro → cofre da loja.
  // RECEBER (fiado quitado pelo botão "Pago" do Financeiro): o PIX do cliente
  // entrou no banco de verdade, mas sem conta o visor do PagBank ficava curto —
  // foram 6 linhas entre 04 e 11/11 (R$ 327,49). Mesma régua da saída.
  let contaDaBaixa = (antes as { conta_id?: string | null } | null)?.conta_id ?? null
  // "Saiu da gaveta" marcado = cédula que saiu do caixa aberto: quem registra é
  // `retirarDoCaixa` (movimentos_caixa), não uma conta. Resolver conta aqui também
  // tiraria o mesmo dinheiro duas vezes (do cofre e da gaveta).
  const ehPagarDaGaveta = antes?.tipo === 'pagar'
    && ((formData?.get('saiu_gaveta') as string) ?? '') === '1'
    && forma.toLowerCase().includes('dinheiro')
  if (!contaDaBaixa && !ehPagarDaGaveta && (antes?.tipo === 'pagar' || antes?.tipo === 'receber')) {
    const lojaId = (antes as { loja_id?: string | null } | null)?.loja_id ?? (await lojaDoLancamento(supabase, id))
    contaDaBaixa = await contaDaForma(supabase, forma, lojaId)
  }

  await logAtividade('pagamento.marcar_pago', {
    lancamento_id: id,
    valor: antes?.valor ?? null,
    cliente: antes?.pessoa_nome ?? null,
    conta: contaDaBaixa,
    forma,
  }, usuario, '/painel/financeiro')
  // valor_pago junto do status: os relatórios de fiado medem o que falta por
  // (valor - valor_pago). Marcar 'pago' deixando valor_pago em 0 fazia a nota sumir
  // da cobrança mas continuar contando como saldo devedor em quem lê a diferença.
  const valor = Number(antes?.valor ?? 0)
  const { data: linhaAtualizada, error } = await supabase.from('lancamentos').update({
    status: 'pago',
    data_pagamento: new Date().toISOString(),
    valor_pago: valor,
    // Grava a forma escolhida: sem isso o lançamento seguia sem forma e o
    // relatório por forma de pagamento ficava cego justamente pro fiado quitado.
    ...(forma ? { forma_pagamento: forma } : {}),
    ...(comprovanteUrl ? { comprovante_url: comprovanteUrl } : {}),
    ...(contaDaBaixa ? { conta_id: contaDaBaixa } : {}),
    updated_at: new Date().toISOString(),
  }).eq('id', id).eq('status', 'pendente').select('id')
  if (error) redirect(com('erro', error.message))
  // Duplo clique: se já estava pago, o filtro 'pendente' não achou linha pra
  // atualizar — para aqui (senão registraria o recebimento 2x na gaveta).
  if (!(linhaAtualizada?.length)) {
    redirect(com('erro', 'Este lançamento já estava pago (talvez outro clique). Recarregue a tela.'))
  }

  // O dinheiro precisa aparecer na gaveta — mas só quando é RECEBER (fiado sendo
  // pago = dinheiro entrando). Pra PAGAR (fornecedor, aluguel...) é dinheiro
  // SAINDO — registrarNoCaixa só sabe gravar 'recebimento', então chamar ela aqui
  // pra um pagar criava um recebimento fantasma, inflando a gaveta do valor
  // exato que na verdade tinha saído (achado testando o Financeiro na prática,
  // 28/08). Conta a pagar quitada já é refletida no saldo da conta via
  // lib/saldos-contas.ts (lancamentos status='pago' + conta_id) — não precisa
  // (e não pode) duplicar em movimentos_caixa.
  const faltava = valor - Number(antes?.valor_pago ?? 0)
  if (faltava > 0 && antes?.tipo === 'receber') {
    const lojaId = await lojaDoLancamento(supabase, id)
    await registrarNoCaixa(
      supabase,
      lojaId,
      Math.round(faltava * 100) / 100,
      forma,   // nunca vazio aqui: 'receber' sem forma já foi recusado acima
      `Fiado recebido — ${antes?.pessoa_nome ?? 'cliente'}`,
      id,
      'financeiro',
    )
  }

  // PAGAR EM DINHEIRO SAI DA GAVETA (decisão do dono, 26/10/2026).
  // O checkbox "Saiu da gaveta" vem marcado por padrão; desmarcado = dinheiro que
  // estava em envelope/cofre, que não passa pela gaveta e não deve mexer nela.
  // Só vale para dinheiro: PIX/cartão não são gaveta.
  const saiuGaveta = ((formData?.get('saiu_gaveta') as string) ?? '') === '1'
  const ehDinheiroTexto = (forma || '').trim().toLowerCase().includes('dinheiro')
  // Compensação não é gaveta nem conta: as dívidas se anulam e nada se move.
  const formaEhCompensacao = ehCompensacao(forma)
  if (faltava > 0 && antes?.tipo === 'pagar' && saiuGaveta && ehDinheiroTexto && !formaEhCompensacao) {
    const lojaId = await lojaDoLancamento(supabase, id)
    const ret = await retirarDoCaixa(
      supabase,
      lojaId,
      Math.round(faltava * 100) / 100,
      `Pagamento em dinheiro — ${antes?.pessoa_nome ?? 'fornecedor/despesa'}`,
      id,
      'financeiro',
    )
    // Gaveta sem saldo para a saída: avisa e manda desmarcar em vez de deixar a
    // gaveta negativa no fechamento (dinheiro de envelope não passa por ela).
    if (!ret.ok && ret.erro && ret.erro.startsWith('A gaveta tem')) {
      redirect(com('erro', ret.erro))
    }
  }

  // PAGAMENTO DE MERCADORIA ABATE A NOTA DO FORNECEDOR.
  // Pagar criava uma linha própria e deixava a nota pendente para sempre: a dívida do
  // fornecedor não acompanhava o dinheiro que saiu (foi o caso da ADL, que aparecia com
  // 26.812,48 quando já tinha 7.355,60 pago). Aqui o valor pago encolhe a nota mais
  // antiga em aberto — a MESMA régua do abatimento de troca (lib/abater-divida.ts).
  // Só para compra de mercadoria: pagar frete, aluguel ou salário não abate nota.
  // A própria nota (linha "COMPRA MERCADORIA - NOTA n") fica de fora — marcar a nota
  // como paga já a tira do pendente, abater de novo contaria duas vezes.
  //
  // A categoria vai pela régua única (`ehCompraDeMercadoria`), não por igualdade com
  // 'Mercadoria': grafias antigas ('Fornecedor / Mercadoria', 'fornecedor/mercadoria')
  // são a mesma coisa, e comparar texto exato deixava o abatimento passar batido.
  const linhaAntes = antes as { descricao?: string | null; categoria?: string | null; pessoa_nome?: string | null } | null
  const ehNota = /COMPRA MERCADORIA/i.test(linhaAntes?.descricao ?? '')
  const pessoaDoPagamento = linhaAntes?.pessoa_nome ?? null
  const ehMercadoria = ehCompraDeMercadoria(linhaAntes?.categoria)
  if (faltava > 0 && antes?.tipo === 'pagar' && !ehNota && ehMercadoria) {
    // Sem fornecedor não há nota para abater. Antes isso passava em silêncio e a
    // dívida ficava maior do que a planilha; agora o operador é avisado na hora.
    if (!pessoaDoPagamento) {
      redirect(`${destino}?erro=${encodeURIComponent('Pagamento de mercadoria sem fornecedor: a dívida não foi abatida. Abra o lançamento, escolha o fornecedor e dê a baixa de novo.')}`)
    }
    const lojaId = await lojaDoLancamento(supabase, id)
    const r = await abaterNaDivida(
      supabase,
      pessoaDoPagamento,
      lojaId,
      Math.round(faltava * 100) / 100,
      `Crédito de pagamento — ${linhaAntes?.descricao ?? 'mercadoria'}`,
      'pagamento',
      // id do cadastro quando existir (a linha pode ter só o nome gravado)
      await pessoaIdPorNome(supabase, pessoaDoPagamento),
      // carimbo que permite desfazer: "Desfazer" devolve exatamente este pedaço da nota
      id,
    )
    // Falha aqui não desfaz o pagamento (o dinheiro saiu de verdade). Avisa o operador
    // para conferir a nota na mão, em vez de a dívida ficar errada em silêncio.
    if (!r.ok) redirect(com('erro', 'Pagamento registrado, mas a baixa na nota não foi aplicada: ' + (r.erro ?? 'erro desconhecido')))
  }

  revalidatePath('/painel/financeiro')
  revalidatePath('/painel/fiados')

  // Confirmação de quem chamou: o painel financeiro usa `_voltar` e recebe
  // o usuário de volta com o resultado na linha de status.
  if (formData?.get('_voltar')) {
    const quem = antes?.pessoa_nome ?? antes?.descricao ?? 'conta'
    redirect(com('msg', (antes?.tipo === 'receber' ? 'Recebimento de ' : 'Pagamento de ') + quem + ' registrado.'))
  }
}

// DESFAZER PAGAMENTO — reverte uma quitação do botão "Pago" (marcarPago).
// Antes não dava: pagamento com forma errada ficava preso, e excluir o lançamento
// deixava o dinheiro órfão na gaveta. Agora o movimento do caixa guarda
// lancamento_id (via registrarNoCaixa) e origem: o desfazer apaga SÓ o movimento
// de origem 'financeiro' (botão "Pago") e devolve o lançamento pra pendente. O
// fiado pago no PDV também liga lancamento_id agora (auditoria), mas com origem
// 'pdv' — e fica FORA deste desfazer (não tira dinheiro real da gaveta).
export async function desfazerPagamento(id: string) {
  const usuario = await requirePermissao('financeiro')
  const supabase = await createServiceClient()

  const { data: lanc, error: erroLanc } = await supabase
    .from('lancamentos')
    .select('valor, valor_pago, tipo, status, pessoa_nome, pessoa_id, descricao, categoria, loja_id, data_vencimento')
    .eq('id', id)
    .maybeSingle()
  if (erroLanc) redirect(`/painel/financeiro?erro=${encodeURIComponent(erroLanc.message)}`)

  const erroTrava = await travarSeMesFechado(supabase, (lanc as { data_vencimento?: string | null } | null)?.data_vencimento?.slice(0, 10) ?? null, 'desfazer este pagamento')
  if (erroTrava) redirect(`/painel/financeiro?erro=${encodeURIComponent(erroTrava)}`)
  if (!lanc || lanc.status !== 'pago') {
    redirect(`/painel/financeiro?erro=${encodeURIComponent('Só é possível desfazer um lançamento já pago.')}`)
  }

  // TRAVA DO MESMO DIA (quitação feita no PDV). Desfazer recebimento de dia anterior
  // mexeria em dinheiro que já foi contado e explicado; aí o caminho é estorno manual
  // com o dono. Vale para qualquer origem — é a mesma regra da devolução em dinheiro.
  {
    const { data: q } = await supabase.from('lancamentos')
      .select('data_pagamento').eq('id', id).maybeSingle()
    const diaPag = (q as { data_pagamento?: string | null } | null)?.data_pagamento
    if (diaPag && diaPag.slice(0, 10) !== hojeSP()) {
      redirect(`/painel/financeiro?erro=${encodeURIComponent(
        `Esse recebimento foi baixado em ${diaPag.slice(8, 10)}/${diaPag.slice(5, 7)} — só dá para desfazer no mesmo dia. ` +
        'Para dia anterior, fale com o dono (o dinheiro já entrou no fechamento).',
      )}`)
    }
  }

  // Movimentos que a baixa jogou no caixa: 'recebimento' (fiado recebido) e
  // 'retirada' (despesa paga em dinheiro saindo da gaveta).
  //
  // Aceita as origens 'financeiro' (botão "Pago") e 'pdv' (F9 do crediário). Antes o
  // PDV era recusado aqui e o botão ficava desabilitado, apontando para uma tela de
  // Fiados que não tinha desfazer — quitação errada no balcão só se corrigia por SQL.
  // Quem chama pela tela já passou pelas travas (só o MESMO dia, caixa aberto).
  const { data: movs, error: erroMov } = await supabase
    .from('movimentos_caixa')
    .select('id, valor, caixa_id, tipo, origem, forma_pagamento')
    .eq('lancamento_id', id)
    .in('tipo', ['recebimento', 'retirada'])
    .in('origem', ['financeiro', 'pdv', 'correcao'])
  if (erroMov) redirect(`/painel/financeiro?erro=${encodeURIComponent(erroMov.message)}`)
  const lista = (movs ?? []) as { id: string; valor: number | null; caixa_id: string | null; tipo?: string; forma_pagamento?: string | null }[]
  // Recebimento devolve dinheiro à gaveta; retirada tirou dinheiro dela. Só o que o
  // "Pago" criou, e com o sinal certo.
  const valorMovido = Math.round(lista.reduce((s, m) => {
    const v = Number(m.valor ?? 0)
    return s + (m.tipo === 'retirada' ? -v : v)
  }, 0) * 100) / 100

  // Pago fora do Financeiro (PDV/OS) não tem movimento ligado — desfazer aqui
  // voltaria a dívida mas deixaria o dinheiro na gaveta (o mesmo bug, ao contrário).
  if (lanc.tipo === 'receber' && lista.length === 0) {
    redirect(`/painel/financeiro?erro=${encodeURIComponent('Esse pagamento não tem movimento no caixa pra desfazer (foi feito fora do Financeiro).')}`)
  }

  // Caixa já fechado: o dinheiro foi contado no fechamento. Apagar o movimento
  // mudaria o passado — recusa e pede estorno manual.
  const caixaIds = [...new Set(lista.map((m) => m.caixa_id).filter((c): c is string => !!c))]
  if (caixaIds.length > 0) {
    const { data: caixas, error: erroCx } = await supabase
      .from('caixas')
      .select('id, status')
      .in('id', caixaIds)
    if (erroCx) redirect(`/painel/financeiro?erro=${encodeURIComponent(erroCx.message)}`)
    if ((caixas ?? []).some((c) => c.status === 'fechado')) {
      redirect(`/painel/financeiro?erro=${encodeURIComponent('Caixa já fechado — não dá pra desfazer sem estorno manual.')}`)
    }
  }

  // Receber: devolve só o que o "Pago" adicionou (preserva parcial anterior).
  // Pagar: zera o pago (a dívida volta inteira).
  const pagoAtual = Number(lanc.valor_pago ?? 0)
  const novoPago = lanc.tipo === 'receber'
    ? Math.max(0, Math.round((pagoAtual - valorMovido) * 100) / 100)
    : 0

  await logAtividade('pagamento.desfazer', {
    lancamento_id: id,
    valor_estornado: valorMovido,
    cliente: lanc.pessoa_nome ?? null,
  }, usuario, '/painel/financeiro')

  // Atômico no banco: apaga o movimento + volta o lançamento pra pendente numa
  // transação só. Antes eram 2 comandos separados — falha no meio deixava a
  // gaveta e a dívida inconsistentes.
  const { error } = await supabase.rpc('desfazer_pagamento_atomico', {
    p_lancamento_id: id,
    p_novo_pago: novoPago,
  })
  if (error) redirect(`/painel/financeiro?erro=${encodeURIComponent(error.message)}`)

  // REDE DE SEGURANÇA: se a RPC do banco ainda for a versão antiga (que só apagava
  // origem 'financeiro'), o movimento do PDV sobraria e a gaveta ficaria errada com o
  // lançamento já pendente. Confere e limpa o resto — vale a pena perder o "atômico"
  // para nunca deixar dinheiro órfão no caixa.
  {
    const { data: sobrou } = await supabase.from('movimentos_caixa')
      .select('id').eq('lancamento_id', id).in('tipo', ['recebimento', 'retirada'])
    if ((sobrou ?? []).length > 0) {
      console.warn('desfazerPagamento: RPC não apagou todos os movimentos; limpando o resto', sobrou)
      await supabase.from('movimentos_caixa').delete().eq('lancamento_id', id).in('tipo', ['recebimento', 'retirada'])
    }
  }

  // HISTÓRICO DE PAGAMENTO: o desfazer apaga o movimento do caixa, mas o recebimento
  // do fiado também grava uma linha em `historico_pagamentos` (F9 do PDV). Sem limpar
  // aqui, a dívida fica com histórico maior que o valor pago — e qualquer conta que
  // some o histórico mente (24/11/2026: Desfazer + re-quitar deixou 68+23+68 numa
  // dívida de 68). Remove do histórico só as linhas dos recebimentos que voltaram;
  // desconto e pagamento parcial antigo continuam lá.
  if (lanc.tipo === 'receber') {
    const recebidos = lista.filter((m) => m.tipo === 'recebimento')
    if (recebidos.length > 0) {
      const { data: histRow } = await supabase.from('lancamentos')
        .select('historico_pagamentos').eq('id', id).maybeSingle()
      const atual = (histRow as { historico_pagamentos?: unknown[] } | null)?.historico_pagamentos
      const hist = Array.isArray(atual) ? [...atual] : []
      const normForma = (s: unknown) => String(s ?? '').trim().toLowerCase()
      let mexeu = false
      for (const m of recebidos) {
        const valorMov = Math.round(Number(m.valor ?? 0) * 100) / 100
        const formaMov = normForma(m.forma_pagamento)
        // uma linha por movimento: casa valor + forma; desconto nunca casa
        const idx = hist.findIndex((h) => {
          const o = h as { valor?: number | null; forma?: string | null; tipo?: string | null }
          if (o?.tipo === 'desconto') return false
          const v = Math.round(Number(o?.valor ?? 0) * 100) / 100
          return v === valorMov && (!formaMov || !o?.forma || normForma(o.forma) === formaMov)
        })
        if (idx >= 0) { hist.splice(idx, 1); mexeu = true }
      }
      if (mexeu) {
        await supabase.from('lancamentos')
          .update({ historico_pagamentos: hist, updated_at: new Date().toISOString() })
          .eq('id', id)
      }
    }
  }

  // DEVOLVE O VALOR PARA A NOTA DO FORNECEDOR.
  // O "Pago" de compra de mercadoria encolhe a nota (`abaterNaDivida`), mas desfazer
  // só voltava o lançamento para pendente: o valor reaparecia como dívida e o
  // abatimento continuava na nota — a dívida do fornecedor ficava maior que a
  // planilha, contando o mesmo dinheiro duas vezes. Cada abatimento gravado desde
  // esta correção carrega o id do lançamento, então dá para devolver só o que ESTA
  // linha encolheu (lib/estorno-abatimento.ts). Abatimento antigo, sem o carimbo,
  // não é estornado — melhor avisar do que chutar valor de volta.
  let notaAviso: string | null = null
  // sucesso (verde) só quando a nota realmente voltou a crescer; o resto é aviso para
  // conferir na mão e tem que aparecer em vermelho
  let notaOk = false
  const ehNotaDesfeita = /COMPRA MERCADORIA/i.test(String(lanc.descricao ?? ''))
  if (lanc.tipo === 'pagar' && !ehNotaDesfeita && ehCompraDeMercadoria(lanc.categoria) && lanc.pessoa_nome) {
    const filtro = supabase.from('lancamentos')
      .select('id, valor, descricao, status, historico_pagamentos')
      .eq('tipo', 'pagar')
      .in('status', ['pendente', 'cancelado'])
      .neq('id', id)
    const { data: notas } = lanc.pessoa_id
      ? await filtro.eq('pessoa_id', lanc.pessoa_id)
      : await filtro.eq('pessoa_nome', lanc.pessoa_nome)
    let devolvido = 0
    for (const nota of (notas ?? []) as { id: string; valor: number | null; descricao: string | null; historico_pagamentos: unknown }[]) {
      const plano = planejarEstornoNota({
        valor: nota.valor, descricao: nota.descricao, historico: nota.historico_pagamentos, lancamentoId: id,
      })
      if (!plano || plano.abatido <= 0) continue
      // Crédito com o fornecedor (valor negativo) criado por ESTA baixa quando o
      // abatimento passou da dívida: não é nota, então não cresce — sai de cena. Sem
      // isso o desfazer devolveria a nota e deixaria o crédito sobrando, inflando o
      // saldo a favor do fornecedor com dinheiro que voltou para a dívida.
      const ehCredito = Number(nota.valor ?? 0) < 0
      const { error: erroNota } = await supabase.from('lancamentos').update({
        valor: ehCredito ? 0 : plano.novoValor,
        status: ehCredito ? 'cancelado' : plano.novoStatus,
        descricao: plano.novaDescricao || nota.descricao,
        historico_pagamentos: plano.novoHistorico,
        updated_at: new Date().toISOString(),
      }).eq('id', nota.id)
      if (erroNota) { notaAviso = erroNota.message; break }
      if (!ehCredito) devolvido = Math.round((devolvido + plano.abatido) * 100) / 100
    }
    // Erro de banco tem prioridade: nunca sobrescrever com mensagem de sucesso.
    if (!notaAviso) {
      if (devolvido > 0) {
        notaOk = true
        notaAviso = `Pagamento desfeito. Devolvido ${formatBRL(devolvido)} para a nota do fornecedor.`
      } else {
        // Não achou o carimbo: baixa feita antes desta correção. Avisar é obrigatório —
        // silêncio aqui é dívida errada que ninguém vê.
        notaAviso = 'Pagamento desfeito, mas a nota do fornecedor NÃO foi devolvida: não achei o abatimento desta linha (baixa feita antes da correção). Confira a nota em Financeiro e ajuste na mão.'
      }
    }
  }

  revalidatePath('/painel/financeiro')
  revalidatePath('/painel/fiados')
  if (notaAviso) {
    redirect(`/painel/financeiro?${notaOk ? 'ok' : 'erro'}=${encodeURIComponent(notaAviso)}`)
  }
}

export async function deletarLancamento(id: string) {
  await requirePermissao('financeiro_lancar')
  const supabase = await createServiceClient()
  // Trava de mês fechado: não apaga lançamento de mês já fechado.
  const { data: alvo } = await supabase.from('lancamentos').select('data_vencimento').eq('id', id).maybeSingle()
  const erroTrava = await travarSeMesFechado(supabase, (alvo as { data_vencimento?: string | null } | null)?.data_vencimento?.slice(0, 10) ?? null, 'apagar este lançamento')
  if (erroTrava) redirect(`/painel/financeiro?erro=${encodeURIComponent(erroTrava)}`)

  const { error } = await supabase.from('lancamentos').delete().eq('id', id)
  // redirect (não throw): chamado pelo BotaoExcluir, que é um <form
  // action={...}> por baixo — sem isso, uma falha (ex: FK bloqueando o
  // delete) derrubava a tela inteira em vez de mostrar o motivo.
  if (error) redirect(`/painel/financeiro?erro=${encodeURIComponent(error.message)}`)
  revalidatePath('/painel/financeiro')
}

// Busca cliente/fornecedor JÁ cadastrado (qualquer tipo) pro campo do lançamento.
// Sob demanda — pessoas tem ~2.5k, não cabe em select.
export async function buscarPessoasFinanceiro(accessToken: string, termo: string): Promise<{ id: string; nome: string }[]> {
  await requirePermissao('financeiro', accessToken)
  const raw = termo.trim()
  if (raw.length < 1) return []
  const supabase = await createServiceClient()
  let q = supabase.from('pessoas').select('id, nome').eq('ativo', true)
  const digitos = raw.replace(/\D/g, '')
  const soDigitos = digitos.length >= 4 && /^[\d.\-/()\s]+$/.test(raw)
  if (soDigitos) {
    q = q.or(`cpf_cnpj.ilike.%${digitos}%,telefone.ilike.%${digitos}%,celular.ilike.%${digitos}%`)
  } else {
    const semAcento = raw.normalize('NFD').split('').filter((c) => { const n = c.charCodeAt(0); return n < 768 || n > 879 }).join('').toLowerCase()
    const palavras = semAcento.replace(/[,()%]/g, ' ').split(/\s+/).filter(Boolean).slice(0, 6)
    if (palavras.length === 0) return []
    for (const w of palavras) q = q.ilike('nome_norm', `%${w}%`)
  }
  const { data } = await q.order('nome').limit(15)
  return data ?? []
}

// Mesma busca, mas já no formato que o <BuscaSugestao> espera ({label, value}).
// O BuscaSugestao é client component — server action passada DIRETO (não inline)
// é o que serializa certo pra fronteira do navegador.
export async function buscarPessoasSugestao(accessToken: string, termo: string): Promise<{ label: string; value: string }[]> {
  const pessoas = await buscarPessoasFinanceiro(accessToken, termo)
  return pessoas.map((p) => ({ label: p.nome, value: p.nome }))
}

// Cria uma pessoa rápida (só o nome) quando não existe — pro campo Cliente/Fornecedor.
// pessoas é tabela do SIGE (PK TEXT) → precisa gerar o id. nome_norm é gerado no banco.
export async function criarPessoaRapida(accessToken: string, nome: string): Promise<{ ok: true; id: string; nome: string } | { ok: false; erro: string }> {
  await requirePermissao('financeiro', accessToken)
  const limpo = nome.trim()
  if (limpo.length < 2) return { ok: false, erro: 'Nome muito curto.' }
  const supabase = await createServiceClient()
  const id = crypto.randomUUID()
  const { error } = await supabase.from('pessoas').insert({ id, nome: limpo, tipo: 'ambos', pessoa_fisica: false, ativo: true })
  if (error) return { ok: false, erro: error.message }
  return { ok: true, id, nome: limpo }
}

// Sangria/Retirada: tira dinheiro de um caixa em 1 clique (vira um lançamento
// 'pagar' já PAGO naquela conta → subtrai do saldo pela via normal).
export async function registrarSangria(formData: FormData) {
  await requirePermissao('financeiro')
  const contaId = (formData.get('conta_id') as string) || ''
  const valor = parseFloat((formData.get('valor') as string) || '0')
  const motivo = ((formData.get('motivo') as string) || '').trim() || 'Sangria / Retirada'
  if (!contaId || !(valor > 0)) redirect(`/painel/contas?aba=saldos&erro=${encodeURIComponent('Escolha a conta e um valor maior que zero.')}`)
  const supabase = await createServiceClient()
  const hoje = hojeSP()
  // Loja vem da conta (ex.: Caixa Petrópolis → Petrópolis) — sem isso a sangria
  // nascia sem loja_id e caía em "Sem loja" no financeiro.
  const { data: conta } = await supabase.from('contas').select('loja_id').eq('id', contaId).maybeSingle()
  const { error } = await supabase.from('lancamentos').insert({
    id: crypto.randomUUID(),
    descricao: motivo, valor, tipo: 'pagar', categoria: 'Sangria / Retirada',
    data_competencia: hoje, data_vencimento: hoje, conta_id: contaId,
    loja_id: (conta as { loja_id?: string | null } | null)?.loja_id ?? null,
    status: 'pago', data_pagamento: new Date().toISOString(), valor_pago: valor, updated_at: new Date().toISOString(),
  })
  if (error) redirect(`/painel/contas?aba=saldos&erro=${encodeURIComponent(error.message)}`)
  revalidatePath('/painel/contas'); revalidatePath('/painel/financeiro')
  redirect(`/painel/contas?aba=saldos&ok=${Date.now()}`)
}

// Gera a folha de salários: uma conta a pagar por funcionário ativo com salário
// > 0, na loja de origem dele (pdv_loja_id ou a única loja permitida). Comissões/
// porcentagens ainda entram à mão (não há regra definida no sistema ainda).
export async function gerarFolha(formData: FormData) {
  await requirePermissao('master')
  const supabase = await createServiceClient()
  const vencimento = (formData.get('vencimento') as string) || hojeSP()

  // Trava de mês fechado: não gera folha de salário com vencimento em mês fechado
  // (mesmo buraco de backdate que criarLancamento, mas por um caminho diferente).
  const erroTravaFolha = await travarSeMesFechado(supabase, vencimento, 'gerar folha de salários')
  if (erroTravaFolha) redirect(`/painel/financeiro?erro=${encodeURIComponent(erroTravaFolha)}`)

  // Respeita a separação por loja: só gera salário de funcionário cuja loja de
  // origem o usuário pode operar (master = todas).
  const { operaveis } = await lojasDoUsuario().catch(() => ({ operaveis: null as { id: string }[] | null }))
  const lojasPermitidasUser = operaveis ? new Set(operaveis.map((l) => l.id)) : null

  const { data } = await supabase
    .from('perfis')
    .select('nome, salario, is_master, pdv_loja_id, lojas_permitidas, vinculo, data_demissao')
    .eq('ativo', true)
    .gt('salario', 0)
  // Perfil de TREINAMENTO/TESTE nunca entra na folha: ele existe para a pessoa
  // treinar no sistema (gente nova ou de outra loja), não é funcionário da casa.
  // Demitido também nunca entra, mesmo que o cadastro tenha sido reativado por
  // engano com salário: data de demissão vencida fecha a folha dele.
  const hojeFolha = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
  const perfis = ((data ?? []) as {
    nome: string; salario: number | null; is_master: boolean | null; pdv_loja_id: string | null
    lojas_permitidas: string[] | null; vinculo: string | null; data_demissao: string | null
  }[]).filter((p) => !p.is_master && p.vinculo !== 'treinamento' && !vinculoEncerrado(p.data_demissao, hojeFolha))

  // Evita duplicar a conta do mês: o salário é obrigação MENSAL, não de um dia.
  // Comparar só a DATA (o que era antes) deixava conviver a folha manual de 30/11
  // com a gerada aqui em 28/11 — salário contado em dobro (11/2026: Leticia,
  // Rodrigo, Vitória e Maria Julia). Agora olha o MÊS do vencimento: se as linhas
  // 'Salários' do mês (qualquer status exceto cancelado) já somam o salário do
  // cadastro, o mês está coberto e a linha não é criada de novo.
  const mesIni = inicioDoMes(vencimento)
  const mesFim = fimDoMes(vencimento)
  const { data: linhasDoMes } = await supabase
    .from('lancamentos')
    .select('pessoa_nome, pessoa_id, valor')
    .eq('tipo', 'pagar')
    .eq('categoria', 'Salários')
    .neq('status', 'cancelado')
    .gte('data_vencimento', mesIni)
    .lte('data_vencimento', mesFim)
  const linhasDaFolha = (linhasDoMes ?? []) as { pessoa_nome: string | null; pessoa_id: string | null; valor: number | null }[]
  const normaliza = (s: string | null | undefined) => (s ?? '').trim().toLowerCase()

  const criados: string[] = []
  const pulados: string[] = []
  for (const p of perfis) {
    const pessoaId = await pessoaIdPorNome(supabase, p.nome)
    const somaDoMes = linhasDaFolha
      .filter((l) => (pessoaId && l.pessoa_id === pessoaId) || (!l.pessoa_id && normaliza(l.pessoa_nome) === normaliza(p.nome)))
      .reduce((s, l) => s + Number(l.valor ?? 0), 0)
    if (salarioJaCoberto(somaDoMes, Number(p.salario ?? 0))) { pulados.push(p.nome); continue }
    const lojaId = p.pdv_loja_id ?? (p.lojas_permitidas && p.lojas_permitidas.length === 1 ? p.lojas_permitidas[0] : null)
    if (!lojaId) { pulados.push(p.nome); continue }
    if (lojasPermitidasUser && !lojasPermitidasUser.has(lojaId)) continue
    const { error } = await supabase.from('lancamentos').insert({
      id: crypto.randomUUID(),
      descricao: `Salário — ${p.nome}`,
      valor: Number(p.salario ?? 0),
      tipo: 'pagar',
      categoria: 'Salários',
      pessoa_nome: p.nome,
      // sem o vínculo o salário fica sem ficha: não aparece na tela da pessoa e o
      // abatimento (que casa pelo cadastro) não enxerga a dívida
      pessoa_id: pessoaId,
      loja_id: lojaId,
      data_competencia: hojeSP(),
      data_vencimento: vencimento,
      status: 'pendente',
      valor_pago: 0,
      updated_at: new Date().toISOString(),
    })
    if (error) redirect(`/painel/financeiro?erro=${encodeURIComponent(error.message)}`)
    criados.push(p.nome)
  }

  revalidatePath('/painel/financeiro')
  if (criados.length === 0) {
    redirect(`/painel/financeiro?erro=${encodeURIComponent('Nenhum salário a gerar (funcionários sem salário, com o mês já coberto, ou sem loja definida).')}`)
  }
  const msg = `${criados.length} salário(s) gerado(s)` + (pulados.length ? ` — pulados (mês coberto/sem loja): ${pulados.join(', ')}` : '')
  redirect(`/painel/financeiro?ok=${encodeURIComponent(msg)}`)
}

// Edição INLINE de um campo do lançamento (direto na lista, sem abrir tela).
// Recebe o id + os campos que o form da linha manda. Não redirect pra não perder
// a posição na lista — só revalida e devolve {ok}.
export async function editarLancamentoInline(id: string, formData: FormData) {
  const usuario = await requirePermissao('financeiro_lancar')
  const supabase = await createServiceClient()
  const valor = Math.max(0, parseFloat((formData.get('valor') as string) || '0'))
  const vencimento = (formData.get('data_vencimento') as string) || null
  const forma = ((formData.get('forma_pagamento') as string) || '').trim() || null
  const categoria = ((formData.get('categoria') as string) || '').trim() || null

  // Trava de mês fechado (inline não redirect: devolve {ok:false} pra linha não sumir).
  const { data: atualInline } = await supabase.from('lancamentos').select('data_vencimento, categoria, tipo').eq('id', id).maybeSingle()
  const erroTrava = (await travarSeMesFechado(supabase, vencimento, 'editar este lançamento'))
    ?? (await travarSeMesFechado(supabase, (atualInline as { data_vencimento?: string | null } | null)?.data_vencimento?.slice(0, 10) ?? null, 'editar este lançamento'))
  if (erroTrava) return { ok: false, erro: erroTrava }

  // A edição na própria linha troca categoria e forma sem passar pelo formulário:
  // sem esta checagem ela era a porta dos fundos do porteiro (categoria inventada ou
  // categoria de venda virando despesa).
  const { categoria: categoriaAntesInline, tipo: tipoInline } = (atualInline ?? {}) as { categoria?: string | null; tipo?: string | null }
  if (categoria && categoria.toLowerCase() !== (categoriaAntesInline ?? '').trim().toLowerCase() && !ehCategoriaAceita(categoria)) {
    return { ok: false, erro: `A categoria "${categoria}" não existe na lista do financeiro.` }
  }
  const erroReceita = erroCategoriaSoReceita(categoria, tipoInline ?? '', categoriaAntesInline)
  if (erroReceita) return { ok: false, erro: erroReceita }

  const { error } = await supabase.from('lancamentos').update({
    valor,
    data_vencimento: vencimento ? `${vencimento}T00:00:00` : null,
    forma_pagamento: forma,
    categoria,
    updated_at: new Date().toISOString(),
  }).eq('id', id)
  if (error) return { ok: false, erro: error.message }

  await logAtividade('lancamento.editar_inline', { lancamento_id: id }, usuario, '/painel/financeiro')
  revalidatePath('/painel/financeiro')
  return { ok: true }
}

// SUGESTÕES DA BUSCA DO FINANCEIRO.
//
// O dono digita "sa" e quer ver a categoria "Salários" — a que existe de verdade,
// com quantos lançamentos e quanto dinheiro. O campo Buscar aceitava só texto
// livre e as opções ficavam num menu fixo; isso não acha nada.
//
// A contagem respeita a loja, o período e o campo de data que estão na tela: a
// sugestão diz o que ele VAI ver depois de clicar, não o número do banco inteiro.
export type SugestaoBusca = {
  tipo: 'termo' | 'setor' | 'categoria' | 'subcategoria' | 'pessoa'
  valor: string
  detalhe: string
  setorChave?: string
  categoria?: string
  n: number
  total: number
}

export async function sugerirFinanceiro(
  accessToken: string,
  termo: string,
  contexto: { loja?: string; de?: string; ate?: string; campo?: string } = {},
): Promise<SugestaoBusca[]> {
  await requirePermissao('financeiro', accessToken)
  const t = termo.trim()
  if (t.length < 2) return []

  // Mesma regra da busca livre: cada vogal e cada c viram curinga de uma letra,
  // então "salarios" acha "Salários" e "franca" acha "França".
  const padrao = t.length >= 3 ? t.toLowerCase().replace(/[aeiouc]/g, '_') : t
  const campo = ['data_vencimento', 'data_competencia', 'data_pagamento'].includes(contexto.campo ?? '')
    ? contexto.campo!
    : 'data_vencimento'

  const supabase = await createServiceClient()
  const base = () => {
    let q = supabase.from('lancamentos').select('categoria, subcategoria, pessoa_nome, valor')
    if (contexto.loja === 'sem') q = q.is('loja_id', null)
    else if (contexto.loja && contexto.loja !== 'todas') q = q.eq('loja_id', contexto.loja)
    if (contexto.de) q = q.gte(campo, contexto.de)
    if (contexto.ate) q = q.lte(campo, contexto.ate)
    return q
  }

  const semAcento = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  const [catsRes, subsRes, pessoasRes] = await Promise.all([
    base().not('categoria', 'is', null).ilike('categoria', '%' + padrao + '%').limit(4000),
    base().not('subcategoria', 'is', null).ilike('subcategoria', '%' + padrao + '%').limit(3000),
    base().not('pessoa_nome', 'is', null).ilike('pessoa_nome', '%' + padrao + '%').limit(4000),
  ])
  type Linha = { categoria: string | null; subcategoria: string | null; pessoa_nome: string | null; valor: number | null }
  const cats = (catsRes.data ?? []) as Linha[]
  const subs = (subsRes.data ?? []) as Linha[]
  const pessoas = (pessoasRes.data ?? []) as Linha[]

  // Ordem: primeiro o que COMEÇA com o que foi digitado, depois o que só contém.
  // Digitar "sa" tem que trazer "Salários" no topo, não uma categoria que só tem
  // a ver com o assunto e mais lançamentos.
  const comeca = (nome: string) => semAcento(nome).startsWith(semAcento(t)) ? 1 : 0
  function agrupar<T extends { valor: number | null }>(linhas: T[], chave: (l: T) => string | null) {
    const mapa = new Map<string, { n: number; total: number }>()
    for (const l of linhas) {
      const k = chave(l)
      if (!k) continue
      const atual = mapa.get(k) ?? { n: 0, total: 0 }
      atual.n += 1
      atual.total += Number(l.valor ?? 0)
      mapa.set(k, atual)
    }
    return [...mapa.entries()].sort((a, b) => {
      const pa = comeca(a[0]), pb = comeca(b[0])
      if (pa !== pb) return pb - pa
      return b[1].n - a[1].n
    })
  }

  const out: SugestaoBusca[] = [
    { tipo: 'termo', valor: t, detalhe: 'procurar no texto das descrições', n: 0, total: 0 },
  ]

  for (const s of SETORES) {
    if (s.label && semAcento(s.label).includes(semAcento(t))) {
      out.push({ tipo: 'setor', valor: s.label, detalhe: 'setor inteiro', setorChave: s.chave, n: 0, total: 0 })
    }
  }

  // O PostgREST corta em 1000 linhas: quando um grupo bate no teto, o valor somado
  // estaria errado. Nesse caso eu conto certo (head count) e NÃO mostro dinheiro —
  // melhor mostrar só "1.000+ lançamentos" do que um total mentiroso.
  const TETO = 1000
  const contador = (coluna: 'categoria' | 'subcategoria' | 'pessoa_nome', valor: string) => {
    let q = supabase.from('lancamentos').select('id', { count: 'exact', head: true }).eq(coluna, valor)
    if (contexto.loja === 'sem') q = q.is('loja_id', null)
    else if (contexto.loja && contexto.loja !== 'todas') q = q.eq('loja_id', contexto.loja)
    if (contexto.de) q = q.gte(campo, contexto.de)
    if (contexto.ate) q = q.lte(campo, contexto.ate)
    return q
  }
  async function grupo(coluna: 'categoria' | 'subcategoria' | 'pessoa_nome', nome: string, dados: { n: number; total: number }) {
    if (dados.n < TETO) return dados
    const { count } = await contador(coluna, nome)
    return { n: count ?? dados.n, total: 0 }
  }

  for (const [nome, dados] of agrupar(cats, (l) => l.categoria).slice(0, 6)) {
    const setor = SETORES.find((s) => s.categorias.some((c) => c.trim().toLowerCase() === nome.trim().toLowerCase()))
    out.push({
      tipo: 'categoria',
      valor: nome,
      detalhe: setor ? setor.emoji + ' ' + setor.label : 'sem setor',
      setorChave: setor?.chave,
      ...(await grupo('categoria', nome, dados)),
    })
  }

  for (const [nome, dados] of agrupar(subs, (l) => l.subcategoria).slice(0, 4)) {
    const linha = subs.find((l) => l.subcategoria === nome)
    out.push({
      tipo: 'subcategoria',
      valor: nome,
      detalhe: 'dentro de ' + (linha?.categoria ?? 'categoria'),
      categoria: linha?.categoria ?? undefined,
      ...(await grupo('subcategoria', nome, dados)),
    })
  }

  for (const [nome, dados] of agrupar(pessoas, (l) => l.pessoa_nome).slice(0, 5)) {
    out.push({ tipo: 'pessoa', valor: nome, detalhe: 'cliente / fornecedor', ...(await grupo('pessoa_nome', nome, dados)) })
  }

  return out
}

// ---------------------------------------------------------------------------
// "PIX do dia" apontado para UMA conta a pagar: o cliente paga o PIX da loja
// direto na chave do fornecedor daquele título. É o caminho da empresa (pagar
// a obrigação pelo título), em vez de escolher fornecedor numa lista.
//
// Grava em `configuracoes` (`pix_do_dia:<loja_id>`), a mesma chave que o bot lê.
// A chave vai pelo cadastro: `chave:<id>` (pessoa_chaves_pix) ou `pessoa:<id>`
// (pessoas.chave_pix). O bot resolve a chave na hora de responder.
// ---------------------------------------------------------------------------
export async function mandarPixDoDiaParaTitulo(
  lancamentoId: string,
  versaoNaTela = '',
): Promise<{ ok: boolean; erro: string | null; rotulo?: string; antes?: string | null }> {
  const usuario = await requirePermissao('pix_do_dia')
  const supabase = await createServiceClient()

  const { data: l } = await supabase.from('lancamentos')
    .select('id, descricao, valor, tipo, status, loja_id, pessoa_id, pessoa_nome')
    .eq('id', lancamentoId).maybeSingle()
  if (!l) return { ok: false, erro: 'Lançamento não encontrado.' }
  if (l.tipo !== 'pagar') return { ok: false, erro: 'Só conta a pagar pode receber o PIX do dia.' }
  if (l.status !== 'pendente') return { ok: false, erro: 'Esta conta não está pendente.' }
  if (!l.loja_id) return { ok: false, erro: 'Conta sem loja: não sei de qual loja é o PIX do dia.' }
  if (!l.pessoa_id) return { ok: false, erro: 'A conta não tem fornecedor cadastrado. Cadastre o fornecedor antes.' }

  // A tela manda a versão que estava vendo: se outra pessoa trocou o PIX do dia
  // desta loja enquanto ela estava aberta, apontar para este título desfaria a
  // troca dela sem ninguém ver (mesma trava da tela Contas).
  const escolhaAtual = (await lerPixDoDia(supabase, [l.loja_id]))[l.loja_id] ?? null
  const conflito = conflitoPixDoDia(escolhaAtual, versaoNaTela)
  if (conflito) return { ok: false, erro: conflito }
  // O que estava valendo antes, para a pessoa ver o que acabou de substituir.
  const antes = escolhaAtual ? `${escolhaAtual.chave ?? '—'}${escolhaAtual.rotulo ? ` (${escolhaAtual.rotulo})` : ''}` : null

  const [{ data: pessoa }, { data: chaves }] = await Promise.all([
    supabase.from('pessoas').select('nome, chave_pix').eq('id', l.pessoa_id).maybeSingle(),
    supabase.from('pessoa_chaves_pix')
      .select('id, chave, favorecido')
      .eq('pessoa_id', l.pessoa_id).eq('ativo', true).not('chave', 'is', null)
      .order('id').limit(1),
  ])
  const nome = pessoa?.nome ?? l.pessoa_nome ?? 'Fornecedor'
  const primeira = chaves?.[0]
  let opcaoId: string
  let chave: string
  let titular: string | null
  if (primeira) {
    opcaoId = `chave:${primeira.id}`
    chave = primeira.chave
    titular = primeira.favorecido ?? nome
  } else if (pessoa?.chave_pix) {
    opcaoId = `pessoa:${l.pessoa_id}`
    chave = pessoa.chave_pix
    titular = nome
  } else {
    return { ok: false, erro: `O fornecedor ${nome} não tem chave PIX cadastrada.` }
  }

  const rotulo = `${nome} — ${l.descricao ?? 'conta'} (${formatBRL(l.valor ?? 0)})`
  const { data: perfil } = await supabase.from('perfis').select('nome').eq('id', usuario.id).maybeSingle()
  const quem = (perfil?.nome as string | undefined) || usuario.email || usuario.id
  const valor = {
    opcao_id: opcaoId,
    rotulo,
    chave,
    titular,
    nota: { id: l.id, descricao: l.descricao, valor: l.valor },
    atualizado_em: new Date().toISOString(),
    atualizado_por: quem,
  }
  const { error } = await supabase.from('configuracoes')
    .upsert({ chave: `pix_do_dia:${l.loja_id}`, valor }, { onConflict: 'chave' })
  if (error) return { ok: false, erro: error.message }

  await logAtividade('pix_do_dia.mandar_para_titulo', { rotulo, chave, loja_id: l.loja_id, lancamento_id: l.id }, usuario)
  revalidatePath('/painel/contas')
  revalidatePath('/painel/financeiro')
  return { ok: true, erro: null, rotulo, antes }
}
