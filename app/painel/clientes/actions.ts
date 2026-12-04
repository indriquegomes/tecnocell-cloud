'use server'

import { createServiceClient, requirePermissao, podeAcao } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { validarCpfCnpj } from '@/lib/validacoes'

// Foto de comprovação do cliente — vai pro bucket PRIVADO `clientes`. Guardamos só o
// caminho (ex: "<id>.jpg"); a exibição gera URL assinada. Devolve o path ou null.
//
// Extensão vem do content-type observado, não do nome do arquivo (que o cliente
// escolhe livremente — "malicioso.html" renomeado pra ".jpg" passava antes disso).
// Bucket privado deixa o risco menor que em produtos (público), mas mesma correção.
const EXT_POR_TIPO: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif',
}
async function uploadFotoCliente(
  supabase: Awaited<ReturnType<typeof createServiceClient>>,
  file: File | null,
  id: string,
): Promise<string | null> {
  if (!file || file.size === 0) return null
  const ext = EXT_POR_TIPO[file.type]
  if (!ext) return null
  const path = `${id}.${ext}`
  const buffer = Buffer.from(await file.arrayBuffer())
  const { error } = await supabase.storage.from('clientes').upload(path, buffer, {
    contentType: file.type,
    upsert: true,
  })
  if (error) return null
  return path
}

// Campos compartilhados entre criar e editar — Novo e Editar são o mesmo formulário
function camposPessoa(formData: FormData, cpfCnpj: string, email: string) {
  const txt = (k: string) => (formData.get(k) as string)?.trim() || null
  return {
    nome: (formData.get('nome') as string)?.trim() || '',
    nome_fantasia: txt('nome_fantasia'),
    tipo: formData.get('tipo') as string,
    pessoa_fisica: formData.get('pessoa_fisica') === 'true',
    cpf_cnpj: cpfCnpj || null,
    rg: txt('rg'),
    data_nascimento: txt('data_nascimento'),
    email: email || null,
    telefone: txt('telefone'),
    celular: txt('celular'),
    cep: txt('cep'),
    endereco: txt('endereco'),
    numero: txt('numero'),
    complemento: txt('complemento'),
    bairro: txt('bairro'),
    cidade: txt('cidade'),
    estado: txt('estado'),
    tabela_preco_id: (() => { const v = txt('tabela_preco_id'); return v === '__padrao__' ? null : v })(),
    limite_credito: Math.max(0, parseFloat(formData.get('limite_credito') as string) || 0),
    // combinado de pagamento do fiado ("paga no fim do dia") — mostrado no crediário do PDV
    rotina_pagamento: txt('rotina_pagamento'),
    // cliente problemático (antes era digitado no nome). getAll() porque o campo tem
    // hidden + checkbox: com get() viria sempre o hidden e nunca marcaria.
    nao_vender: formData.getAll('nao_vender').includes('1'),
    nao_vender_motivo: txt('nao_vender_motivo'),
    // BLOQUEIO de verdade: o PDV recusa a venda; só sai com a senha de liberação da loja
    bloqueado_venda: formData.getAll('bloqueado_venda').includes('1'),
    // aviso que SAI NO CUPOM/NOTA (o cliente vê) — separado do aviso interno
    aviso_nota: txt('aviso_nota'),
    permite_fiado: formData.getAll('permite_fiado').includes('1'),
    vendedor_id: txt('vendedor_id'),
    origem: txt('origem'),
    observacoes: txt('observacoes'),
    // Fornecedor: chave Pix (pra pagar) + formas que aceita
    chave_pix: txt('chave_pix'),
    tipo_chave_pix: txt('tipo_chave_pix'),
    formas_pagamento: (formData.getAll('formas_pagamento') as string[]).filter(Boolean),
    forma_padrao: txt('forma_padrao'),
  }
}

// Fornecedor é obrigado a ter chave Pix no cadastro (dono 24/09) — é como ele é pago.
const EXIGE_CHAVE = ['fornecedor', 'ambos']

// Traduz o erro cru do Postgres (nome do índice único) pra mensagem que a pessoa
// entende. Índice vem de supabase/migrations/2026-08-25-pessoas-cpf-email-unico.sql.
function mensagemDuplicidade(msgPostgres: string): string {
  if (msgPostgres.includes('pessoas_cpf_cnpj_unique')) return 'Já existe um cadastro com este CPF/CNPJ.'
  if (msgPostgres.includes('pessoas_email_unique')) return 'Já existe um cadastro com este e-mail.'
  return 'Já existe um cadastro com esses dados.'
}

export async function criarPessoa(formData: FormData) {
  await requirePermissao('clientes')
  const supabase = await createServiceClient()

  // pessoas não tem constraint única em cpf_cnpj/email — essas checagens são a
  // única coisa que evita duplicidade. Erro descartado deixava passar sem
  // confirmar se já existe outro cadastro igual.
  const cpfCnpj = (formData.get('cpf_cnpj') as string)?.trim()
  if (cpfCnpj) {
    const { valido } = validarCpfCnpj(cpfCnpj)
    if (!valido) redirect(`/painel/clientes/novo?erro=${encodeURIComponent('CPF ou CNPJ inválido.')}`)
    const { data: existente, error: erroDup } = await supabase.from('pessoas').select('id').eq('cpf_cnpj', cpfCnpj).maybeSingle()
    if (erroDup) redirect(`/painel/clientes/novo?erro=${encodeURIComponent('Não deu pra checar duplicidade: ' + erroDup.message)}`)
    if (existente) redirect(`/painel/clientes/novo?erro=${encodeURIComponent('Já existe um cadastro com este CPF/CNPJ.')}`)
  }

  const email = (formData.get('email') as string)?.trim()
  if (email) {
    const { data: existente, error: erroDup } = await supabase.from('pessoas').select('id').eq('email', email).maybeSingle()
    if (erroDup) redirect(`/painel/clientes/novo?erro=${encodeURIComponent('Não deu pra checar duplicidade: ' + erroDup.message)}`)
    if (existente) redirect(`/painel/clientes/novo?erro=${encodeURIComponent('Já existe um cadastro com este e-mail.')}`)
  }

  const campos = camposPessoa(formData, cpfCnpj, email)
  if (!campos.nome) redirect(`/painel/clientes/novo?erro=${encodeURIComponent('Nome não pode ficar vazio.')}`)
  if (EXIGE_CHAVE.includes(campos.tipo) && !campos.chave_pix) redirect(`/painel/clientes/novo?erro=${encodeURIComponent('Fornecedor precisa ter a chave Pix preenchida.')}`)
  if (!(await podeAcao('credito_limite'))) campos.limite_credito = 0
  const id = crypto.randomUUID()
  const foto_url = await uploadFotoCliente(supabase, formData.get('foto') as File | null, id)
  const { error } = await supabase.from('pessoas').insert({
    id,
    ...campos,
    foto_url,
  })
  // 23505 = unique_violation. Pega a corrida que a checagem lá em cima sozinha não
  // pega (migrations 2026-08-25-pessoas-cpf-email-unico.sql) -- mensagem amigável
  // em vez do erro cru do Postgres.
  if (error?.code === '23505') redirect(`/painel/clientes/novo?erro=${encodeURIComponent(mensagemDuplicidade(error.message))}`)
  if (error) redirect(`/painel/clientes/novo?erro=${encodeURIComponent(error.message)}`)
  revalidatePath('/painel/clientes')
  redirect('/painel/clientes')
}

export async function editarPessoa(id: string, formData: FormData) {
  await requirePermissao('clientes')
  const supabase = await createServiceClient()

  const cpfCnpj = (formData.get('cpf_cnpj') as string)?.trim()
  if (cpfCnpj) {
    const { valido } = validarCpfCnpj(cpfCnpj)
    if (!valido) redirect(`/painel/clientes/${id}/editar?erro=${encodeURIComponent('CPF ou CNPJ inválido.')}`)
    const { data: existente, error: erroDup } = await supabase.from('pessoas').select('id').eq('cpf_cnpj', cpfCnpj).neq('id', id).maybeSingle()
    if (erroDup) redirect(`/painel/clientes/${id}/editar?erro=${encodeURIComponent('Não deu pra checar duplicidade: ' + erroDup.message)}`)
    if (existente) redirect(`/painel/clientes/${id}/editar?erro=${encodeURIComponent('Já existe outro cadastro com este CPF/CNPJ.')}`)
  }

  const email = (formData.get('email') as string)?.trim()
  if (email) {
    const { data: existente, error: erroDup } = await supabase.from('pessoas').select('id').eq('email', email).neq('id', id).maybeSingle()
    if (erroDup) redirect(`/painel/clientes/${id}/editar?erro=${encodeURIComponent('Não deu pra checar duplicidade: ' + erroDup.message)}`)
    if (existente) redirect(`/painel/clientes/${id}/editar?erro=${encodeURIComponent('Já existe outro cadastro com este e-mail.')}`)
  }

  const campos: Partial<ReturnType<typeof camposPessoa>> & { foto_url?: string } = camposPessoa(formData, cpfCnpj, email)
  if (!campos.nome) redirect(`/painel/clientes/${id}/editar?erro=${encodeURIComponent('Nome não pode ficar vazio.')}`)
  if (campos.tipo && EXIGE_CHAVE.includes(campos.tipo) && !campos.chave_pix) redirect(`/painel/clientes/${id}/editar?erro=${encodeURIComponent('Fornecedor precisa ter a chave Pix preenchida.')}`)
  // sem permissão: não mexe no limite de crédito (preserva o existente)
  if (!(await podeAcao('credito_limite'))) delete campos.limite_credito
  // só troca a foto se enviaram uma nova (senão preserva a atual)
  const novaFoto = await uploadFotoCliente(supabase, formData.get('foto') as File | null, id)
  if (novaFoto) campos.foto_url = novaFoto
  const { error } = await supabase.from('pessoas').update(campos).eq('id', id)
  if (error?.code === '23505') redirect(`/painel/clientes/${id}/editar?erro=${encodeURIComponent(mensagemDuplicidade(error.message))}`)
  if (error) redirect(`/painel/clientes/${id}/editar?erro=${encodeURIComponent(error.message)}`)
  revalidatePath('/painel/clientes')
  redirect('/painel/clientes')
}

// Quem já movimentou (venda ou crédito) não pode ser apagado — perderia histórico.
// Se a checagem falhar, trata como SE TIVESSE movimento (bloqueia o apagar) —
// o risco de travar uma exclusão à toa é bem menor que apagar um cliente com
// histórico de verdade por causa de uma falha de banco não detectada.
async function temMovimento(supabase: Awaited<ReturnType<typeof createServiceClient>>, id: string) {
  const [{ count: nv, error: ev }, { count: nc, error: ec }] = await Promise.all([
    supabase.from('vendas').select('id', { count: 'exact', head: true }).eq('pessoa_id', id),
    supabase.from('creditos_clientes').select('id', { count: 'exact', head: true }).eq('pessoa_id', id),
  ])
  if (ev || ec) return true
  return (nv ?? 0) > 0 || (nc ?? 0) > 0
}

export async function deletarPessoa(id: string) {
  await requirePermissao('clientes')
  const supabase = await createServiceClient()
  if (await temMovimento(supabase, id)) {
    redirect(`/painel/clientes?erro=${encodeURIComponent('Este cadastro já tem histórico (venda/crédito) e não pode ser excluído. Use Inativar.')}`)
  }
  const { error } = await supabase.from('pessoas').delete().eq('id', id)
  // redirect (não throw): mesmo bug de produtos/financeiro — BotaoExcluir é
  // um <form action> por baixo, throw derruba a tela inteira.
  if (error) redirect(`/painel/clientes?erro=${encodeURIComponent(error.message)}`)
  revalidatePath('/painel/clientes')
}

// Criar cliente DIRETO do PDV (o balcão precisa cadastrar quem chegou pra vender na hora).
// Diferente de criarPessoa: usa token (o PDV não tem cookie de action), RETORNA a pessoa
// em vez de redirecionar, e coleta só o essencial + foto opcional. Permissão 'pdv' basta —
// quem opera o caixa pode cadastrar o cliente da venda.
export type ResultadoCriarCliente =
  | { ok: true; pessoa: { id: string; nome: string; cpf_cnpj: string | null; tabela_preco_id: string | null } }
  | { ok: false; erro: string }

export async function criarClientePDV(accessToken: string, formData: FormData): Promise<ResultadoCriarCliente> {
  try {
    await requirePermissao('pdv', accessToken)
    const supabase = await createServiceClient()

    const nome = (formData.get('nome') as string)?.trim()
    if (!nome) return { ok: false, erro: 'Informe o nome do cliente.' }

    const cpfCnpj = (formData.get('cpf_cnpj') as string)?.trim() || ''
    if (cpfCnpj) {
      const { valido } = validarCpfCnpj(cpfCnpj)
      if (!valido) return { ok: false, erro: 'CPF ou CNPJ inválido.' }
      const { data: existente, error: erroDup } = await supabase.from('pessoas').select('id, nome').eq('cpf_cnpj', cpfCnpj).maybeSingle()
      if (erroDup) return { ok: false, erro: 'Não deu pra checar duplicidade: ' + erroDup.message }
      if (existente) return { ok: false, erro: `Já existe cadastro com este CPF/CNPJ (${existente.nome}).` }
    }

    const txt = (k: string) => (formData.get(k) as string)?.trim() || null
    const id = crypto.randomUUID()
    const foto_url = await uploadFotoCliente(supabase, formData.get('foto') as File | null, id)

    const { data, error } = await supabase.from('pessoas').insert({
      id,
      nome,
      tipo: 'cliente',
      pessoa_fisica: true,
      ativo: true,
      cpf_cnpj: cpfCnpj || null,
      rg: txt('rg'),
      telefone: txt('telefone'),
      celular: txt('celular'),
      email: txt('email'),
      data_nascimento: txt('data_nascimento'),   // vazio vira null (evita timestamp inválido)
      cep: txt('cep'),
      endereco: txt('endereco'),
      numero: txt('numero'),
      complemento: txt('complemento'),
      bairro: txt('bairro'),
      cidade: txt('cidade'),
      estado: txt('estado'),
      tabela_preco_id: (() => { const v = txt('tabela_preco_id'); return v === '__padrao__' ? null : v })(),
      foto_url,
    }).select('id, nome, cpf_cnpj, tabela_preco_id').single()
    if (error) return { ok: false, erro: error.code === '23505' ? mensagemDuplicidade(error.message) : error.message }

    revalidatePath('/painel/clientes')
    return { ok: true, pessoa: data }
  } catch (e) {
    return { ok: false, erro: e instanceof Error && e.message ? e.message : 'Erro ao cadastrar cliente.' }
  }
}

export async function inativarPessoa(id: string) {
  await requirePermissao('clientes')
  const supabase = await createServiceClient()
  await supabase.from('pessoas').update({ ativo: false }).eq('id', id)
  revalidatePath('/painel/clientes')
}

export async function reativarPessoa(id: string) {
  await requirePermissao('clientes')
  const supabase = await createServiceClient()
  await supabase.from('pessoas').update({ ativo: true }).eq('id', id)
  revalidatePath('/painel/clientes')
}
