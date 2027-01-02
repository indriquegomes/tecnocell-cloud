'use server'

import { createServiceClient, requirePermissao, permissoesEfetivas } from '@/lib/supabase/server'
import { temPermissao } from '@/lib/permissoes'
import { logAtividade } from '@/lib/log-atividade'
import { opcoesPixDoDia, lerPixDoDia, conflitoPixDoDia } from '@/lib/pix-do-dia-bot'
import { chaveDeFornecedor } from '@/lib/chave-conta'
import { hojeSP } from '@/lib/utils'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'

// A chave PIX da conta decide para onde vai o dinheiro do cliente e é lida no fechamento
// de caixa para saber o que é conta nossa. Trocar a chave (e o titular) exige a permissão
// própria `chave_pix` — ter o Financeiro não basta. O resto da conta continua editável
// por quem tem o Financeiro: sem a permissão, a chave simplesmente não é tocada.
const ERRO_CHAVE_SEM_PERMISSAO =
  'Trocar a chave PIX da conta é só com o dono ou a gerente. A conta não foi alterada.'

async function podeTrocarChavePix(usuarioId: string): Promise<boolean> {
  const { permissoes, isMaster } = await permissoesEfetivas(usuarioId)
  return temPermissao(permissoes ?? [], 'chave_pix', isMaster)
}

function campos(formData: FormData) {
  const saldoRaw = parseFloat((formData.get('saldo_inicial') as string) || '0')
  return {
    nome: (formData.get('nome') as string)?.trim(),
    tipo: (formData.get('tipo') as string) === 'caixa' ? 'caixa' : 'banco',
    saldo_inicial: isNaN(saldoRaw) ? 0 : saldoRaw,
    loja_id: (formData.get('loja_id') as string) || null,   // vínculo com a loja (empresa)
    // Pix desta conta — sai na cobrança de fiado pelo WhatsApp. Vazio vira
    // null pra não gravar string em branco e a cobrança conseguir só omitir.
    chave_pix: ((formData.get('chave_pix') as string) || '').trim() || null,
    titular:   ((formData.get('titular')   as string) || '').trim() || null,
    // Identificação bancária: é o que permite amarrar o saldo ao extrato.
    banco:        ((formData.get('banco')        as string) || '').trim() || null,
    agencia:      ((formData.get('agencia')      as string) || '').trim() || null,
    numero_conta: ((formData.get('numero_conta') as string) || '').trim() || null,
  }
}

// Todo redirect volta com `aba=contas`: o cadastro de conta e a transferência
// moram nessa aba, mas a tela abre em "saldos" por padrão. Sem isso, salvar
// jogava a pessoa noutra aba e o registro recém-criado sumia da frente — quem
// cadastra acha que não salvou e cadastra de novo. (Achado no check-up de 27/08.)
export async function criarConta(formData: FormData) {
  const usuario = await requirePermissao('financeiro')
  const supabase = await createServiceClient()
  const dados = campos(formData)
  if (dados.chave_pix || dados.titular) {
    if (!(await podeTrocarChavePix(usuario.id))) {
      redirect(`/painel/contas?aba=contas&erro=${encodeURIComponent(ERRO_CHAVE_SEM_PERMISSAO)}`)
    }
  }
  const erroChave = await chaveDeFornecedor(supabase, dados.chave_pix)
  if (erroChave) redirect(`/painel/contas?aba=contas&erro=${encodeURIComponent(erroChave)}`)
  const { error } = await supabase.from('contas').insert({ ...dados, ativa: true })
  if (error) redirect(`/painel/contas?aba=contas&erro=${encodeURIComponent(error.message)}`)
  if (dados.chave_pix) {
    await logAtividade('conta.chave_pix', { conta: dados.nome, de: null, para: dados.chave_pix, titular: dados.titular, origem: 'contas.nova' }, usuario, '/painel/contas')
  }
  revalidatePath('/painel/contas')
  revalidatePath('/painel/formas-pagamento')
  redirect(`/painel/contas?aba=contas&ok=${Date.now()}`)
}

export async function editarConta(id: string, formData: FormData) {
  const usuario = await requirePermissao('financeiro')
  const supabase = await createServiceClient()
  const dados = campos(formData)
  const { data: antes } = await supabase.from('contas').select('nome, chave_pix, titular').eq('id', id).maybeSingle()
  // Os campos de chave só vão no formulário de quem tem a permissão própria; a marca
  // `chave_tocada` é o que diz que vieram. Sem ela, a edição da conta (nome, banco,
  // saldo, status) segue normal e a chave atual fica intocada — nunca vira nula por
  // ausência de campo.
  const tocouChave = formData.get('chave_tocada') === '1'
  const mudouChave = tocouChave && (
    (antes?.chave_pix ?? null) !== (dados.chave_pix ?? null) ||
    (antes?.titular ?? null) !== (dados.titular ?? null)
  )
  if (mudouChave) {
    if (!(await podeTrocarChavePix(usuario.id))) {
      redirect(`/painel/contas?editar=${id}&erro=${encodeURIComponent(ERRO_CHAVE_SEM_PERMISSAO)}`)
    }
    const erroChave = await chaveDeFornecedor(supabase, dados.chave_pix)
    if (erroChave) redirect(`/painel/contas?editar=${id}&erro=${encodeURIComponent(erroChave)}`)
  }
  const atualizacao = {
    nome: dados.nome,
    tipo: dados.tipo,
    saldo_inicial: dados.saldo_inicial,
    loja_id: dados.loja_id,
    banco: dados.banco,
    agencia: dados.agencia,
    numero_conta: dados.numero_conta,
    ...(tocouChave ? { chave_pix: dados.chave_pix, titular: dados.titular } : {}),
    ativa: formData.get('ativa') === 'true',
  }
  const { error } = await supabase.from('contas')
    .update(atualizacao)
    .eq('id', id)
  if (error) redirect(`/painel/contas?editar=${id}&erro=${encodeURIComponent(error.message)}`)
  if (mudouChave) {
    await logAtividade('conta.chave_pix', {
      conta_id: id,
      conta: antes?.nome ?? dados.nome,
      de: antes?.chave_pix ?? null,
      para: dados.chave_pix ?? null,
      titular_de: antes?.titular ?? null,
      titular_para: dados.titular ?? null,
      origem: 'contas.editar',
    }, usuario, '/painel/contas')
  }
  revalidatePath('/painel/contas')
  revalidatePath('/painel/formas-pagamento')
  redirect(`/painel/contas?aba=contas&ok=${Date.now()}`)
}

export async function criarTransferencia(formData: FormData) {
  await requirePermissao('financeiro')
  const origem = formData.get('conta_origem_id') as string
  const destino = formData.get('conta_destino_id') as string
  const valor = parseFloat(formData.get('valor') as string) || 0
  const data = (formData.get('data') as string) || hojeSP()
  const observacao = ((formData.get('observacao') as string) || '').trim() || null
  const err = (m: string) => redirect(`/painel/contas?aba=contas&erro=${encodeURIComponent(m)}`)
  if (!origem || !destino) err('Escolha a conta de origem e a de destino.')
  if (origem === destino) err('Origem e destino não podem ser a mesma conta.')
  if (valor <= 0) err('Informe um valor maior que zero.')

  const supabase = await createServiceClient()
  const { error } = await supabase.from('transferencias').insert({ conta_origem_id: origem, conta_destino_id: destino, valor, data, observacao })
  if (error) err(error.message)
  revalidatePath('/painel/contas')
  redirect(`/painel/contas?aba=contas&ok=${Date.now()}`)
}

export async function deletarTransferencia(id: string) {
  await requirePermissao('financeiro')
  const supabase = await createServiceClient()
  await supabase.from('transferencias').delete().eq('id', id)
  revalidatePath('/painel/contas')
}

export async function deletarConta(id: string) {
  await requirePermissao('financeiro')
  const supabase = await createServiceClient()
  const { error } = await supabase.from('contas').delete().eq('id', id)
  if (error) redirect(`/painel/contas?aba=contas&erro=${encodeURIComponent('Não dá pra excluir: há formas de pagamento usando esta conta.')}`)
  revalidatePath('/painel/contas')
}

// "PIX do dia" do bot de WhatsApp: escolhe, por loja, para onde vai a chave que o
// bot manda ao cliente. A escolha é revalidada aqui — o formulário pode mandar
// qualquer id, então só vale se for uma das opções daquela loja.
export async function salvarPixDoDia(formData: FormData) {
  // Permissão própria (não vem com o módulo Financeiro): a chave escolhida aqui é a que
  // o cliente recebe para pagar.
  const usuario = await requirePermissao('pix_do_dia')
  const lojaId = (formData.get('loja_id') as string) || ''
  const opcaoId = (formData.get('opcao_id') as string) || ''
  const destino = (erro: string): never => redirect(`/painel/contas?aba=saldos&erroPix=${encodeURIComponent(erro)}`)
  if (!lojaId) destino('Loja não informada.')

  const supabase = await createServiceClient()

  // A tela manda a versão que estava vendo: se outra pessoa trocou o PIX do dia da
  // loja nesse meio-tempo, salvar desfaria a troca dela sem ninguém ver. Recusa e
  // manda recarregar (ver `conflitoPixDoDia`).
  const versaoNaTela = (formData.get('versao') as string) || ''
  const escolhaAtual = (await lerPixDoDia(supabase, [lojaId]))[lojaId] ?? null
  const conflito = conflitoPixDoDia(escolhaAtual, versaoNaTela)
  if (conflito) return destino(conflito)

  // Sem escolha = volta ao padrão (a conta da loja). É o "cancelar" da tela.
  if (!opcaoId) {
    const { error } = await supabase.from('configuracoes').delete().eq('chave', `pix_do_dia:${lojaId}`)
    if (error) destino(error.message)
    revalidatePath('/painel/contas')
    redirect(`/painel/contas?aba=saldos&okPix=${Date.now()}`)
  }

  const opcoes = (await opcoesPixDoDia(supabase, [lojaId]))[lojaId] ?? []
  const escolhida = opcoes.find((o) => o.id === opcaoId)
  if (!escolhida) return destino('Escolha uma conta ou fornecedor com chave PIX cadastrada.')

  // Quem trocou: nome do perfil (a pessoa reconhece o nome, não o e-mail).
  const { data: perfil } = await supabase.from('perfis').select('nome').eq('id', usuario.id).maybeSingle()
  const quem = (perfil?.nome as string | undefined) || usuario.email || usuario.id

  const valor = {
    opcao_id: escolhida.id,
    rotulo: escolhida.rotulo,
    chave: escolhida.chave,
    titular: escolhida.titular,
    atualizado_em: new Date().toISOString(),
    atualizado_por: quem,
  }
  const { error } = await supabase.from('configuracoes')
    .upsert({ chave: `pix_do_dia:${lojaId}`, valor }, { onConflict: 'chave' })
  if (error) destino(error.message)

  revalidatePath('/painel/contas')
  redirect(`/painel/contas?aba=saldos&okPix=${Date.now()}`)
}
