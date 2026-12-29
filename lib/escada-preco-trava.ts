import type { createServiceClient } from '@/lib/supabase/server'
import { verificarSenhaLiberacao } from '@/lib/senha-liberacao'
import { logAtividade } from '@/lib/log-atividade'
import {
  problemasDaEscada,
  problemasTexto,
  MOTIVO_LIBERADO_PELO_DONO,
  type Degraus,
} from '@/lib/escada-preco'

type SB = Awaited<ReturnType<typeof createServiceClient>>

export type ResultadoTrava =
  | { ok: true; liberadoComSenha: boolean }
  | { ok: false; mensagem: string }

// PORTEIRO do lançamento de preço (regra do dono, 29/12/2026): a escada
// custo → tabela 1 → tabela 2 → varejo tem que estar em ordem. Se um degrau
// cair no custo ou abaixo dele, ou se um degrau ficar abaixo do anterior, o
// lançamento NÃO passa — a não ser que o dono libere com a senha de liberação
// (a mesma que já vale para devolução fora da regra no PDV).
//
// Sem senha digitada a mensagem já ensina o caminho: "para salvar assim, digite
// a senha do dono". Com senha errada, diz que a senha está errada. Senha de
// liberação não configurada no ambiente/banco também é explicada, senão a tela
// pareceria só recusar sem motivo.
//
// ponytail: aqui é o porteiro; quem escreve o texto de cada degrau é
// `lib/escada-preco.ts`, testado em `test/escada-preco.test.ts`.
export async function exigirEscadaEmOrdem(
  degraus: Degraus,
  senha: string | null | undefined,
  usuario?: { id: string; email: string | null } | null,
): Promise<ResultadoTrava> {
  const problemas = problemasDaEscada(degraus)
  if (problemas.length === 0) return { ok: true, liberadoComSenha: false }

  const texto = problemasTexto(problemas)
  const digitada = (senha ?? '').trim()
  if (!digitada) {
    return {
      ok: false,
      mensagem: `${texto} Esse preço dá prejuízo ou quebra a ordem das tabelas. Para salvar assim, digite a senha de liberação do dono.`,
    }
  }

  const conferida = await verificarSenhaLiberacao(digitada)
  if (conferida.ok) return { ok: true, liberadoComSenha: true }

  // Senha errada fica registrada (sem o valor digitado, nunca): é o rastro de quem
  // tentou passar um preço fora da escada sem autorização.
  await logAtividade('preco.escada_senha_errada', { degraus: problemas.map((p) => p.chave) }, usuario ?? null)

  return {
    ok: false,
    mensagem:
      conferida.motivo === 'nao_configurada'
        ? `${texto} A senha de liberação não está configurada no sistema — o dono precisa definir em Configurações.`
        : `${texto} Senha de liberação incorreta.`,
  }
}

// Rastro do preço salvo fora da escada com a senha do dono. Grava o motivo
// `liberado_pelo_dono` com os preços que ficaram gravados; é isso que tira a
// peça do aviso da estoquista e deixa registrado quem mandou salvar assim.
export async function registrarLiberacaoDaEscada(
  supabase: SB,
  produtoId: string,
  usuario: { id: string; email: string | null },
): Promise<void> {
  const { data: degraus } = await supabase
    .from('v_produto_precos_escada')
    .select('custo, atacado1, atacado2, varejo')
    .eq('produto_id', produtoId)
    .maybeSingle()
  if (!degraus) return

  const { data: perfil } = await supabase.from('perfis').select('nome').eq('id', usuario.id).maybeSingle()
  const d = degraus as { custo?: number | null; atacado1?: number | null; atacado2?: number | null; varejo?: number | null }

  const { error } = await supabase.from('precos_explicacoes').insert({
    produto_id: produtoId,
    motivo: MOTIVO_LIBERADO_PELO_DONO,
    obs: 'Preço salvo fora da escada com a senha de liberação do dono.',
    custo: d.custo ?? null,
    atacado1: d.atacado1 ?? null,
    atacado2: d.atacado2 ?? null,
    varejo: d.varejo ?? null,
    criado_por: usuario.id,
    criado_por_nome: (perfil as { nome?: string } | null)?.nome ?? usuario.email ?? null,
  })
  // falhar aqui não desfaz o preço (já gravado) — só aparece no log do servidor
  if (error) console.error('registrarLiberacaoDaEscada:', error.message)
}
