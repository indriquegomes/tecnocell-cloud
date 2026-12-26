'use server'

import { createServiceClient, requirePermissao } from '@/lib/supabase/server'
import { opcoesPixDoDia, lerPixDoDia, conflitoPixDoDia } from '@/lib/pix-do-dia-bot'
import { erroChaveDeFornecedor, fornecedorDonoDaChave, type ChaveCadastrada } from '@/lib/chave-conta'
import { hojeSP } from '@/lib/utils'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'

// Chave de fornecedor não vai na conta da loja: quem paga fornecedor é o "PIX do
// dia". Devolve a mensagem de erro quando a chave pertence a um fornecedor
// cadastrado, ou null quando pode gravar. Compara normalizado — a mesma chave vive
// em formatos diferentes (com e sem pontuação) e foi assim que se misturou.
// Só olha chave ATIVA do fornecedor: chave desligada é justamente a que foi movida
// para uma conta (é o caso da chave da STOR ONE, onde a loja recebe de cliente).
async function chaveDeFornecedor(
  supabase: Awaited<ReturnType<typeof createServiceClient>>,
  chave: string | null,
): Promise<string | null> {
  if (!chave) return null
  const [{ data: chaves }, { data: pessoas }, { data: lojas }] = await Promise.all([
    supabase.from('pessoa_chaves_pix')
      .select('chave, pessoas(nome, tipo)')
      .eq('ativo', true)
      .not('chave', 'is', null),
    supabase.from('pessoas')
      .select('nome, chave_pix')
      .not('chave_pix', 'is', null)
      .in('tipo', ['fornecedor', 'ambos']),
    supabase.from('lojas').select('cnpj'),
  ])
  const cadastradas: ChaveCadastrada[] = []
  for (const k of (chaves ?? []) as { chave: string | null; pessoas: { nome: string; tipo: string } | { nome: string; tipo: string }[] | null }[]) {
    const p = Array.isArray(k.pessoas) ? k.pessoas[0] : k.pessoas
    if (!p) continue
    if (p.tipo !== 'fornecedor' && p.tipo !== 'ambos') continue
    cadastradas.push({ chave: k.chave, nome: p.nome })
  }
  for (const p of (pessoas ?? []) as { nome: string; chave_pix: string | null }[]) {
    cadastradas.push({ chave: p.chave_pix, nome: p.nome })
  }
  const dono = fornecedorDonoDaChave(chave, cadastradas, (lojas ?? []).map((l) => (l as { cnpj: string | null }).cnpj))
  return dono ? erroChaveDeFornecedor(chave, dono) : null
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
  await requirePermissao('financeiro')
  const supabase = await createServiceClient()
  const dados = campos(formData)
  const erroChave = await chaveDeFornecedor(supabase, dados.chave_pix)
  if (erroChave) redirect(`/painel/contas?aba=contas&erro=${encodeURIComponent(erroChave)}`)
  const { error } = await supabase.from('contas').insert({ ...dados, ativa: true })
  if (error) redirect(`/painel/contas?aba=contas&erro=${encodeURIComponent(error.message)}`)
  revalidatePath('/painel/contas')
  revalidatePath('/painel/formas-pagamento')
  redirect(`/painel/contas?aba=contas&ok=${Date.now()}`)
}

export async function editarConta(id: string, formData: FormData) {
  await requirePermissao('financeiro')
  const supabase = await createServiceClient()
  const dados = campos(formData)
  const erroChave = await chaveDeFornecedor(supabase, dados.chave_pix)
  if (erroChave) redirect(`/painel/contas?editar=${id}&erro=${encodeURIComponent(erroChave)}`)
  const { error } = await supabase.from('contas')
    .update({ ...dados, ativa: formData.get('ativa') === 'true' })
    .eq('id', id)
  if (error) redirect(`/painel/contas?editar=${id}&erro=${encodeURIComponent(error.message)}`)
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
