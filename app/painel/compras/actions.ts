'use server'

import { createServiceClient, requirePermissaoAny, fetchAll } from '@/lib/supabase/server'
import { hojeSP } from '@/lib/utils'
import crypto from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { IMEI_ATIVO } from '@/lib/imei'
import { aplicaBusca, palavrasBusca } from '@/lib/busca-produtos'
import { produtoNaClasse } from '@/lib/nota-classes'
import { lerItensDasFotos, casarProdutos, type FotoNota, type ItemCasado, type ItemLido } from '@/lib/nota-leitura'
import { marcarChegadasDaNota } from '@/lib/encomendas'

export async function criarNotaEntrada(formData: FormData) {
  await requirePermissaoAny(['compras', 'notas_entrada'])
  const supabase = await createServiceClient()
  // NF é opcional: se vier vazio, gera um número aleatório de 6 dígitos
  // (pra não precisar digitar quando a mercadoria chega sem nota).
  const numeroInformado = ((formData.get('numero') as string) || '').trim()
  const numeroNota = numeroInformado || String(Math.floor(100000 + Math.random() * 900000))
  // Fornecedor obrigatório: é ele que liga cada produto ao fornecedor certo (o
  // nome/marca do produto não basta — vários fornecedores vendem a mesma marca).
  const fornecedorId = ((formData.get('fornecedor_id') as string) || '').trim()
  if (!fornecedorId) {
    redirect(`/painel/compras/nova?erro=${encodeURIComponent('Escolha o fornecedor da nota — é ele que liga os produtos ao fornecedor certo.')}`)
  }
  const { data: nota, error } = await supabase.from('notas_entrada').insert({
    numero: numeroNota,
    fornecedor_id: fornecedorId,
    data_emissao: (formData.get('data_emissao') as string) || null,
    data_entrada: (formData.get('data_entrada') as string) || hojeSP(),
    observacoes: (formData.get('observacoes') as string) || null,
    status: 'pendente',
    valor_total: 0,
  }).select('id').single()
  if (error) redirect(`/painel/compras/nova?erro=${encodeURIComponent(error.message)}`)
  revalidatePath('/painel/compras')
  redirect(`/painel/compras/${nota!.id}`)
}

export async function receberNota(id: string) {
  await requirePermissaoAny(['compras', 'notas_entrada'])
  const supabase = await createServiceClient()

  // IMEI/SÉRIE DESLIGADO (decisão do dono, 04/11/2026): a entrada de nota não
  // exige mais número de série. Guarda antiga mantida abaixo, desligada por
  // `IMEI_ATIVO = false` — ligar de volta é só trocar a constante em lib/imei.ts.
  if (IMEI_ATIVO) {
    const { data: itens } = await supabase.from('itens_nota_entrada').select('produto_id, quantidade, series').eq('nota_id', id)
    if (itens && itens.length > 0) {
      const produtoIds = [...new Set(itens.map((i) => i.produto_id).filter(Boolean))] as string[]
      const { data: produtos } = await supabase.from('produtos').select('id, nome, controla_serie').in('id', produtoIds)
      const produtoPorId = new Map((produtos ?? []).map((p) => [p.id, p]))
      for (const item of itens) {
        const produto = item.produto_id ? produtoPorId.get(item.produto_id) : null
        if (!produto?.controla_serie) continue
        const qtdSeries = Array.isArray(item.series) ? item.series.length : 0
        if (qtdSeries !== item.quantidade) {
          redirect(`/painel/compras/${id}?erro=${encodeURIComponent(`"${produto.nome}" controla IMEI: faltam ${item.quantidade - qtdSeries} de ${item.quantidade} pra cadastrar antes de confirmar.`)}`)
        }
      }
    }
  }

  // fornecedor da nota — usado pra ligar cada produto ao fornecedor certo ao receber
  const { data: notaEntrada } = await supabase
    .from('notas_entrada')
    .select('numero, valor_total, fornecedor_id, data_emissao, data_entrada')
    .eq('id', id).maybeSingle()

  // Loja que recebeu: vem do depósito do primeiro item. É lida ANTES do RPC porque a
  // entrada pode mexer nos itens; depois só sobraria chutar a loja.
  const lojaRecebida = await lojaDaNota(supabase, id)

  // entrada atômica no estoque + IMEIs + atualiza custo do produto (tudo ou nada)
  const { error } = await supabase.rpc('receber_nota_entrada', { p_nota_id: id })
  if (error) redirect(`/painel/compras/${id}?erro=${encodeURIComponent(error.message)}`)

  // Liga os produtos desta nota ao fornecedor (fornecedor_id). É o que permite filtrar
  // o financeiro por fornecedor (ex: Inova) sem depender do nome/marca do produto.
  if (notaEntrada?.fornecedor_id) {
    const { data: itensNota } = await supabase.from('itens_nota_entrada').select('produto_id').eq('nota_id', id)
    const produtoIds = [...new Set((itensNota ?? []).map((i) => i.produto_id).filter(Boolean))] as string[]
    if (produtoIds.length > 0) {
      const { error: erroForn } = await supabase.from('produtos').update({ fornecedor_id: notaEntrada.fornecedor_id }).in('id', produtoIds)
      if (erroForn) console.error('receberNota: falha ao ligar fornecedor aos produtos:', erroForn.message)
    }
  }

  // A COMPRA VIROU DÍVIDA. Receber a mercadoria tem que criar a conta a pagar do
  // fornecedor: sem isso o estoque sobe e a dívida não nasce, e o Financeiro passa a
  // mostrar só o que alguém lembrou de digitar à mão.
  await lancarDividaDaNota(supabase, notaEntrada, lojaRecebida)

  // A peça que o cliente encomendou entrou pela nota: a encomenda daquele produto passa
  // a "chegou" e aparece no aviso da tela dos vendedores.
  await marcarChegadasDaNota(supabase, id).catch(() => 0)

  revalidatePath('/painel/compras')
  revalidatePath(`/painel/compras/${id}`)
  revalidatePath('/painel/estoque')
  revalidatePath('/painel/financeiro')
}

// Loja dona do depósito que recebeu a nota (null quando a nota ainda não tem item).
async function lojaDaNota(
  supabase: Awaited<ReturnType<typeof createServiceClient>>,
  notaId: string,
): Promise<string | null> {
  const { data: item } = await supabase
    .from('itens_nota_entrada').select('deposito_id').eq('nota_id', notaId).limit(1).maybeSingle()
  const deposito = (item as { deposito_id?: string | null } | null)?.deposito_id
  if (!deposito) return null
  const { data: dep } = await supabase.from('depositos').select('loja_id').eq('id', deposito).maybeSingle()
  return (dep as { loja_id?: string | null } | null)?.loja_id ?? null
}

// Cria a conta a pagar da nota recebida.
// IDEMPOTENTE de propósito: se já existe lançamento a pagar com a mesma descrição para
// o mesmo fornecedor, não cria outro. Receber a nota duas vezes não pode dobrar a
// dívida — e nota que já foi lançada à mão também não ganha uma segunda linha.
async function lancarDividaDaNota(
  supabase: Awaited<ReturnType<typeof createServiceClient>>,
  nota: { numero: string | null; valor_total: number | null; fornecedor_id: string | null; data_emissao: string | null; data_entrada: string | null } | null,
  lojaId: string | null,
) {
  if (!nota) return
  const valor = Number(nota.valor_total ?? 0)
  if (valor <= 0) return   // nota sem item lançado não gera dívida

  const descricao = `COMPRA MERCADORIA - NOTA ${nota.numero}`
  const busca = supabase.from('lancamentos').select('id').eq('tipo', 'pagar').eq('descricao', descricao)
  const { data: ja } = nota.fornecedor_id
    ? await busca.eq('pessoa_id', nota.fornecedor_id).maybeSingle()
    : await busca.is('pessoa_id', null).maybeSingle()
  if (ja) return

  const { data: fornecedor } = nota.fornecedor_id
    ? await supabase.from('pessoas').select('nome').eq('id', nota.fornecedor_id).maybeSingle()
    : { data: null }

  const dia = nota.data_emissao ?? nota.data_entrada ?? hojeSP()
  const { error } = await supabase.from('lancamentos').insert({
    id: crypto.randomUUID(),
    descricao,
    valor,
    tipo: 'pagar',
    categoria: 'Mercadoria',
    pessoa_nome: (fornecedor as { nome?: string } | null)?.nome ?? null,
    pessoa_id: nota.fornecedor_id ?? null,
    loja_id: lojaId,
    data_competencia: dia,
    data_vencimento: dia,
    status: 'pendente',
    valor_pago: 0,
    updated_at: new Date().toISOString(),
  })
  // Falha aqui não desfaz o estoque (já entrou) — então avisa no log do servidor,
  // que é onde a equipe olha quando um número do Financeiro não aparece.
  if (error) console.error('receberNota: conta a pagar da nota', nota.numero, 'não foi criada:', error.message)
}

// Salva a lista de IMEIs digitados/lidos pra um item da nota (produto
// controla_serie). Substitui a lista inteira — mais simples que diff.
export async function salvarSeriesItem(itemId: string, notaId: string, series: string[]) {
  await requirePermissaoAny(['compras', 'notas_entrada'])
  const supabase = await createServiceClient()
  const limpas = [...new Set(series.map((s) => s.trim()).filter(Boolean))]
  const { error } = await supabase.from('itens_nota_entrada').update({ series: limpas }).eq('id', itemId)
  if (error) return { ok: false, erro: error.message }
  revalidatePath(`/painel/compras/${notaId}`)
  return { ok: true }
}

export async function estornarNota(id: string) {
  await requirePermissaoAny(['compras', 'notas_entrada'])
  const supabase = await createServiceClient()
  // devolve o estoque e marca cancelada (atômico)
  const { error } = await supabase.rpc('estornar_nota_entrada', { p_nota_id: id })
  if (error) redirect(`/painel/compras/${id}?erro=${encodeURIComponent(error.message)}`)
  revalidatePath('/painel/compras')
  revalidatePath(`/painel/compras/${id}`)
  revalidatePath('/painel/estoque')
}

export async function deletarNota(id: string) {
  await requirePermissaoAny(['compras', 'notas_entrada'])
  const supabase = await createServiceClient()
  // nota recebida mexeu no estoque — não pode sumir sem estornar antes
  const { data: nota } = await supabase.from('notas_entrada').select('status').eq('id', id).maybeSingle()
  if (nota?.status === 'recebida') {
    redirect(`/painel/compras?erro=${encodeURIComponent('Esta nota já foi recebida (mexeu no estoque). Estorne a nota antes de excluir.')}`)
  }
  const { error: eItens } = await supabase.from('itens_nota_entrada').delete().eq('nota_id', id)
  if (eItens) redirect(`/painel/compras?erro=${encodeURIComponent(eItens.message)}`)
  const { error } = await supabase.from('notas_entrada').delete().eq('id', id)
  if (error) redirect(`/painel/compras?erro=${encodeURIComponent(error.message)}`)
  revalidatePath('/painel/compras')
}

export async function editarNota(id: string, formData: FormData) {
  await requirePermissaoAny(['compras', 'notas_entrada'])
  const supabase = await createServiceClient()
  const { data: nota } = await supabase.from('notas_entrada').select('status').eq('id', id).maybeSingle()
  if (nota?.status !== 'pendente') {
    redirect(`/painel/compras/${id}?erro=${encodeURIComponent('Só dá pra editar uma nota pendente.')}`)
  }
  const { error } = await supabase.from('notas_entrada').update({
    numero: (formData.get('numero') as string)?.trim() || null,
    fornecedor_id: (formData.get('fornecedor_id') as string) || null,
    data_emissao: (formData.get('data_emissao') as string) || null,
    data_entrada: (formData.get('data_entrada') as string) || hojeSP(),
    observacoes: (formData.get('observacoes') as string)?.trim() || null,
  }).eq('id', id)
  if (error) redirect(`/painel/compras/${id}?erro=${encodeURIComponent(error.message)}`)
  revalidatePath(`/painel/compras/${id}`)
  redirect(`/painel/compras/${id}`)
}

export async function removerItemNota(itemId: string, notaId: string) {
  await requirePermissaoAny(['compras', 'notas_entrada'])
  const supabase = await createServiceClient()
  const { error: eDel } = await supabase.from('itens_nota_entrada').delete().eq('id', itemId)
  if (eDel) redirect(`/painel/compras/${notaId}?erro=${encodeURIComponent(eDel.message)}`)
  const { data: itens } = await supabase.from('itens_nota_entrada').select('total_item').eq('nota_id', notaId)
  const total = itens?.reduce((s, i) => s + (i.total_item ?? 0), 0) ?? 0
  const { error: eTot } = await supabase.from('notas_entrada').update({ valor_total: total }).eq('id', notaId)
  if (eTot) redirect(`/painel/compras/${notaId}?erro=${encodeURIComponent(eTot.message)}`)
  revalidatePath(`/painel/compras/${notaId}`)
}

export async function editarItemNota(itemId: string, notaId: string, formData: FormData) {
  await requirePermissaoAny(['compras', 'notas_entrada'])
  const supabase = await createServiceClient()
  // Math.max: mesmo buraco achado em produtos/financeiro (25/08) -- sem isso dava
  // pra forcar quantidade/preco negativo direto no campo escondido do form.
  const quantidade = Math.max(1, Math.round(parseFloat(formData.get('quantidade') as string)) || 1)
  const preco = Math.max(0, parseFloat(formData.get('preco_unitario') as string) || 0)
  const { error: eUpd } = await supabase.from('itens_nota_entrada')
    .update({ quantidade, preco_unitario: preco, total_item: quantidade * preco })
    .eq('id', itemId)
  if (eUpd) redirect(`/painel/compras/${notaId}?erro=${encodeURIComponent(eUpd.message)}`)
  const { data: itens } = await supabase.from('itens_nota_entrada').select('total_item').eq('nota_id', notaId)
  const total = itens?.reduce((s, i) => s + (i.total_item ?? 0), 0) ?? 0
  const { error: eTot } = await supabase.from('notas_entrada').update({ valor_total: total }).eq('id', notaId)
  if (eTot) redirect(`/painel/compras/${notaId}?erro=${encodeURIComponent(eTot.message)}`)
  revalidatePath(`/painel/compras/${notaId}`)
}

export async function adicionarItemNota(notaId: string, formData: FormData) {
  await requirePermissaoAny(['compras', 'notas_entrada'])
  const supabase = await createServiceClient()
  // Math.max: mesmo buraco achado em produtos/financeiro (25/08) -- sem isso dava
  // pra forcar quantidade/preco negativo direto no campo escondido do form.
  const quantidade = Math.max(1, Math.round(parseFloat(formData.get('quantidade') as string)) || 1)
  const preco = Math.max(0, parseFloat(formData.get('preco_unitario') as string) || 0)

  const { error: eIns } = await supabase.from('itens_nota_entrada').insert({
    nota_id: notaId,
    produto_id: formData.get('produto_id') as string,
    deposito_id: formData.get('deposito_id') as string,
    quantidade,
    preco_unitario: preco,
    total_item: quantidade * preco,
  })
  if (eIns) throw new Error(eIns.message)

  const { data: itens } = await supabase.from('itens_nota_entrada').select('total_item').eq('nota_id', notaId)
  const total = itens?.reduce((s, i) => s + (i.total_item ?? 0), 0) ?? 0
  const { error: eTot } = await supabase.from('notas_entrada').update({ valor_total: total }).eq('id', notaId)
  if (eTot) throw new Error(eTot.message)

  revalidatePath(`/painel/compras/${notaId}`)
}

// ── IMPORTAR NOTA POR FOTO ──────────────────────────────────────────────────
// A menina manda as fotos da nota que chegou; o leitor devolve os itens casados
// com o catálogo e a tela mostra tudo editável. A nota SEMPRE nasce PENDENTE —
// receber (mover estoque) continua sendo decisão de gente, no detalhe da nota.

export type GrupoNota = { itens: ItemCasado[]; classe: string | null }
export type LeituraResultado =
  | { ok: true; grupos: GrupoNota[]; aviso?: string }
  | { ok: false; message: string }

function mimeDaFoto(buf: Buffer): string {
  if (buf[0] === 0x89 && buf[1] === 0x50) return 'image/png'
  if (buf[0] === 0x47 && buf[1] === 0x49) return 'image/gif'
  if (buf[0] === 0x52 && buf[1] === 0x49 && buf[8] === 0x57 && buf[9] === 0x45) return 'image/webp'
  return 'image/jpeg'
}

// BUSCA DE PRODUTO PRA LINHA DA NOTA — servidor, 12 resultados.
//
// A tela do importador carregava o catálogo inteiro (8.177 produtos) só pra montar
// um `<select>`: quase meio mega de HTML e uma lista em que ninguém acha nada. Aqui
// a busca é por palavra (mesma régua do PDV: número exige palavra inteira) e a
// classe da nota filtra a família antes de devolver.
export async function buscarProdutosNota(termo: string, classe: string | null) {
  await requirePermissaoAny(['compras', 'notas_entrada'])
  const palavras = palavrasBusca(termo ?? '')
  if (!palavras.length) return []
  const supabase = await createServiceClient()
  let q = supabase.from('produtos').select('id, nome, categoria').eq('ativo', true)
  q = aplicaBusca(q, 'busca_norm', palavras)
  const { data, error } = await q.order('nome').limit(40)
  if (error) {
    // base antiga sem busca_norm: cai no ilike simples
    let f = supabase.from('produtos').select('id, nome, categoria').eq('ativo', true)
    for (const w of palavras) f = f.ilike('nome', `%${w}%`)
    const alt = await f.order('nome').limit(40)
    return (alt.data ?? []).slice(0, 12) as { id: string; nome: string; categoria: string | null }[]
  }
  const achados = (data ?? []) as { id: string; nome: string; categoria: string | null }[]
  const daClasse = achados.filter((p) => produtoNaClasse(p, classe))
  // classe que não achou nada não pode zerar a busca: devolve o que a palavra achou
  return (daClasse.length ? daClasse : achados).slice(0, 12)
}

export async function lerNotaFotos(_prev: LeituraResultado | null, formData: FormData): Promise<LeituraResultado> {
  try {
    await requirePermissaoAny(['compras', 'notas_entrada'])
    const fotos = (formData.getAll('fotos') as File[]).filter((f) => f && f.size > 0)
    if (!fotos.length) return { ok: false, message: 'Anexe pelo menos uma foto da nota.' }
    if (fotos.length > 12) return { ok: false, message: 'Mande no máximo 12 páginas por leitura. A nota é a mesma — se tiver mais, mande o resto numa segunda leitura.' }
    const totalBytes = fotos.reduce((s, f) => s + f.size, 0)
    // O teto é da infraestrutura: o Next corta a server action em 4 MB (next.config.ts)
    // e a Vercel em ~4,5 MB. A tela COMPRIME as fotos no navegador antes de enviar,
    // então cabem ~10 páginas. Passar daqui é foto que não comprimiu.
    if (totalBytes > 3.8 * 1024 * 1024) {
      return { ok: false, message: 'As fotos somam mais de 3,8 MB mesmo depois de comprimidas. Mande em duas leituras — a nota é a mesma, os itens somam.' }
    }

    const partes: FotoNota[] = []
    for (const f of fotos) {
      const buf = Buffer.from(await f.arrayBuffer())
      const mime = /^image\/(jpeg|png|webp|gif)$/i.test(f.type || '') ? f.type! : mimeDaFoto(buf)
      partes.push({ mime, b64: buf.toString('base64') })
    }

    // A classe da nota (o que a pessoa escolheu na tela, ou o que a nota declara no
    // topo) reduz o universo do casamento de ~8 mil produtos para algumas centenas.
    const classePedida = ((formData.get('classe') as string) || '').trim() || null
    const supabase = await createServiceClient()
    const produtos = await fetchAll<{ id: string; nome: string; categoria: string | null }>((from, to) =>
      supabase.from('produtos').select('id, nome, categoria').eq('ativo', true).order('nome').range(from, to))

    // UMA FOTO POR CHAMADA, item por item somado.
    //
    // Mandar as 3 páginas numa chamada só fazia o motor de visão transcrever apenas a
    // PRIMEIRA imagem — a nota de 3 páginas vinha com 1/3 dos itens. Lendo foto por
    // foto (3 de cada vez, para não estourar o limite do provedor) e juntando as
    // listas em ordem de página, todas as páginas entram.
    const lerUma = async (p: FotoNota) => {
      try { return await lerItensDasFotos([p], classePedida) } catch { return { itens: [], classe: null as string | null } }
    }
    const resultados: { itens: ItemLido[]; classe: string | null }[] = []
    for (let i = 0; i < partes.length; i += 3) {
      resultados.push(...await Promise.all(partes.slice(i, i + 3).map(lerUma)))
    }
    const itens = resultados.flatMap((r) => r.itens)
    const classe = classePedida || resultados.find((r) => r.classe)?.classe || null
    if (!itens.length) {
      return { ok: false, message: 'Não consegui ler itens nestas fotos. Confira se estão legíveis e tente de novo — ou lance a nota pela tela normal.' }
    }
    // página que não rendeu nada não pode passar em silêncio: o item dela ficaria de fora
    const paginasFalhas = resultados.map((r, i) => (r.itens.length ? 0 : i + 1)).filter((n) => n > 0)
    const aviso = paginasFalhas.length
      ? `Não consegui ler ${paginasFalhas.length === 1 ? 'a página' : 'as páginas'} ${paginasFalhas.join(', ')} — confira se está legível (foto torta/escura) e lance essas linhas à mão, ou leia de novo só essa página.`
      : undefined
    return { ok: true, grupos: [{ itens: casarProdutos(itens, produtos, classe), classe }], aviso }
  } catch (e) {
    console.error('lerNotaFotos:', e instanceof Error ? e.message : e)
    return { ok: false, message: 'Erro ao ler as fotos. Tente de novo.' }
  }
}

// CRIA A NOTA a partir do que foi lido.
//
// Uma leitura = uma nota (as fotos são páginas dela). O estoque NÃO muda aqui:
// receber continua sendo ato separado, dentro da nota.
export async function criarNotasDosItens(formData: FormData) {
  await requirePermissaoAny(['compras', 'notas_entrada'])
  const supabase = await createServiceClient()
  const erro = (m: string) => redirect(`/painel/compras/importar?erro=${encodeURIComponent(m)}`)

  const depositoId = ((formData.get('deposito_id') as string) || '').trim()
  if (!depositoId) erro('Escolha a loja/estoque que vai receber a mercadoria.')
  const dataEntrada = (formData.get('data_entrada') as string) || hojeSP()
  const dataEmissao = (formData.get('data_emissao') as string) || null
  const observacoes = ((formData.get('observacoes') as string) || '').trim() || 'Nota lida por foto no importador'
  const numeroBase = ((formData.get('numero_base') as string) || '').trim()

  const criadas: { id: string; numero: string }[] = []
  for (let g = 0; g < 12; g++) {
    const fornecedorId = ((formData.get(`nota_${g}_fornecedor`) as string) || '').trim()
    if (!fornecedorId) continue

    const itens: { produto_id: string; quantidade: number; preco_unitario: number }[] = []
    for (let i = 0; i < 200; i++) {
      const produtoId = (formData.get(`nota_${g}_item_${i}_produto`) as string | null) || ''
      if (!produtoId) continue
      const quantidade = Math.max(1, Math.round(Number(formData.get(`nota_${g}_item_${i}_qtd`)) || 1))
      const preco = Math.max(0, Math.round((Number(String(formData.get(`nota_${g}_item_${i}_preco`)).replace(',', '.')) || 0) * 100) / 100)
      itens.push({ produto_id: produtoId, quantidade, preco_unitario: preco })
    }
    // fornecedor escolhido e nenhuma linha: é engano, não pode virar nota vazia
    if (!itens.length) {
      erro(`A nota ${g + 1} está com fornecedor escolhido e nenhum item. Escolha o produto das linhas dela — ou tire a linha.`)
    }

    const numeroInformado = ((formData.get(`nota_${g}_numero`) as string) || '').trim()
    const numero = numeroInformado
      || (numeroBase && Number.isFinite(Number(numeroBase)) ? String(Number(numeroBase) + criadas.length) : String(Math.floor(100000 + Math.random() * 900000)))
    const valorTotal = itens.reduce((s, i) => s + i.quantidade * i.preco_unitario, 0)

    const { data: nota, error } = await supabase.from('notas_entrada').insert({
      numero,
      fornecedor_id: fornecedorId,
      data_emissao: dataEmissao,
      data_entrada: dataEntrada,
      observacoes,
      status: 'pendente',
      valor_total: valorTotal,
    }).select('id').single()
    if (error) erro(`Nota ${numero}: ${error.message}`)

    const { error: eItens } = await supabase.from('itens_nota_entrada').insert(itens.map((i) => ({
      nota_id: nota!.id,
      produto_id: i.produto_id,
      deposito_id: depositoId,
      quantidade: i.quantidade,
      preco_unitario: i.preco_unitario,
      total_item: i.quantidade * i.preco_unitario,
    })))
    if (eItens) {
      // não deixa nota vazia pela metade: se os itens falharem, desfaz a nota
      await supabase.from('notas_entrada').delete().eq('id', nota!.id)
      erro(`Erro ao gravar os itens da nota ${numero}: ${eItens.message}`)
    }
    criadas.push({ id: nota!.id, numero })
  }

  if (!criadas.length) erro('Escolha o fornecedor de pelo menos uma nota antes de criar.')
  revalidatePath('/painel/compras')
  redirect(criadas.length === 1 ? `/painel/compras/${criadas[0].id}` : '/painel/compras')
}
