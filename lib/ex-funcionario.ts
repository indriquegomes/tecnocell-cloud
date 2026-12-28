import type { createServiceClient } from '@/lib/supabase/server'
import { pessoaIdPorNome } from '@/lib/pessoa-por-nome'

type SB = Awaited<ReturnType<typeof createServiceClient>>

// Apaga um ex-funcionário do app POR INTEIRO: login, cadastro de perfil, registros de
// RH (ponto e banco de horas) e o cadastro dele como CLIENTE em `pessoas`.
//
// O histórico de VENDAS fica guardado: `vendas.vendedor_nome` é texto, sem ligação com
// o cadastro. O que sai é o cadastro dele — é a regra do dono (27/12/2026): ao editar a
// saída do funcionário, tudo dele sai do app.
//
// Cadastro de cliente com venda, crédito ou lançamento no nome NÃO é apagado: vira
// inativo. Apagar sumiria com dívida de fiado e com o crédito de quem comprou — o
// dinheiro é real e a ficha tem que continuar existindo para cobrar.
export async function apagarExFuncionario(supabase: SB, userId: string): Promise<{ ok: boolean; message?: string }> {
  const { data: perfil } = await supabase
    .from('perfis')
    .select('id, nome, is_master, cargo_id')
    .eq('id', userId)
    .maybeSingle()
  // Já foi apagado: nada a fazer (clicar duas vezes não é erro).
  if (!perfil) return { ok: true, message: 'Cadastro já não existia.' }
  if (perfil.is_master) return { ok: false, message: 'Não dá pra apagar conta Master.' }
  if (perfil.cargo_id) {
    const { data: cargo } = await supabase.from('cargos').select('is_master').eq('id', perfil.cargo_id as string).maybeSingle()
    if (cargo?.is_master) return { ok: false, message: 'Não dá pra apagar conta de cargo Master.' }
  }

  // 1) Referências que travariam o delete (FK sem cascade).
  await supabase.from('lembretes_feitos').delete().eq('perfil_id', userId)
  await supabase.from('escala_excecoes').update({ criado_por: null }).eq('criado_por', userId)
  await supabase.from('lembretes').update({ criado_por: null }).eq('criado_por', userId)
  // Caixa aberto por ela: solta o vínculo e MANTÉM a linha do caixa (valores, horários e
  // loja são história do fechamento).
  const { error: errCaixa } = await supabase.from('caixas').update({ aberto_por: null }).eq('aberto_por', userId)
  if (errCaixa) return { ok: false, message: 'Falha ao soltar o caixa do cadastro: ' + errCaixa.message }

  // 2) Registros de RH (sem FK — apaga na mão).
  await supabase.from('pontos').delete().eq('usuario_id', userId)
  await supabase.from('banco_horas').delete().eq('usuario_id', userId)

  // 3) O cadastro (escalas/escala_excecoes/lembretes dele vão por CASCADE).
  const { error: errPerfil } = await supabase.from('perfis').delete().eq('id', userId)
  if (errPerfil) return { ok: false, message: 'Falha ao apagar cadastro: ' + errPerfil.message }

  // 4) O login.
  const { error: errAuth } = await supabase.auth.admin.deleteUser(userId)
  if (errAuth) return { ok: false, message: 'Cadastro apagado, mas o login falhou: ' + errAuth.message }

  // 5) O cadastro dele como CLIENTE (nome igual ao do perfil).
  let avisoCliente = ''
  try {
    const pessoaId = await pessoaIdPorNome(supabase, perfil.nome as string)
    if (pessoaId) {
      const [{ count: nv }, { count: nc }, { count: nl }] = await Promise.all([
        supabase.from('vendas').select('id', { count: 'exact', head: true }).eq('pessoa_id', pessoaId),
        supabase.from('creditos_clientes').select('id', { count: 'exact', head: true }).eq('pessoa_id', pessoaId),
        supabase.from('lancamentos').select('id', { count: 'exact', head: true }).eq('pessoa_id', pessoaId),
      ])
      const temHistorico = (nv ?? 0) > 0 || (nc ?? 0) > 0 || (nl ?? 0) > 0
      if (temHistorico) {
        await supabase.from('pessoas').update({ ativo: false }).eq('id', pessoaId)
        avisoCliente = ' O cadastro de cliente ficou inativo, não apagado: tem venda, crédito ou conta no nome.'
      } else {
        await supabase.from('pessoas').delete().eq('id', pessoaId)
        avisoCliente = ' O cadastro de cliente também foi apagado.'
      }
    }
  } catch {
    // Não deixa a falha do cliente desfazer o resto: o perfil e o login já saíram.
    avisoCliente = ' Não deu para conferir o cadastro de cliente; confira na tela Clientes.'
  }

  return { ok: true, message: 'Ex-funcionário apagado do app. O histórico de vendas dele ficou guardado.' + avisoCliente }
}
