'use server'

import { createServiceClient, requirePermissao } from '@/lib/supabase/server'
import { hashSenha, verificarSenhaLiberacao } from '@/lib/senha-liberacao'
import { chaveEntregas, montaEntregasLoja, zonasDaLoja } from '@/lib/entregas-lojas'
import { chaveHorario, HORARIO_PADRAO } from '@/lib/horario-loja'

type State = { ok: boolean; erro: string | null }

export async function salvarConfiguracoes(_prev: State, formData: FormData): Promise<State> {
  await requirePermissao('usuarios')
  const supabase = await createServiceClient()

  const valorEmpresa = {
    nome_empresa: formData.get('nome_empresa') as string,
    cnpj: formData.get('cnpj') as string,
    telefone: formData.get('telefone') as string,
    endereco: formData.get('endereco') as string,
    cidade: formData.get('cidade') as string,
    estado: formData.get('estado') as string,
    site: formData.get('site') as string,
    moeda: formData.get('moeda') as string,
    timezone: formData.get('timezone') as string,
  }

  const limiteDivergenciaRaw = parseFloat(formData.get('limite_divergencia') as string)
  const comissaoRaw = parseFloat(formData.get('comissao_percentual') as string)
  const valorPdv = {
    limite_divergencia: isNaN(limiteDivergenciaRaw) ? 0 : Math.max(0, limiteDivergenciaRaw),
    comissao_percentual: isNaN(comissaoRaw) ? 0 : Math.max(0, comissaoRaw),
    // horários do lembrete de fechar o caixa (loja fecha 19h na semana / 17h no sábado)
    hora_fechar_semana: (formData.get('hora_fechar_semana') as string) || '18:30',
    hora_fechar_sabado: (formData.get('hora_fechar_sabado') as string) || '16:30',
  }

  // Horários de entrega do bot do WhatsApp — UM JOGO POR LOJA (zonas próprias de cada
  // uma: Cidade/Interior/Guapimirim em Teresópolis; Itaipava/Bairro/Centro em Petrópolis).
  // A chave antiga `entregas` continua sendo gravada com os dados de Petrópolis porque
  // é o que o bot antigo (run.mjs) lê.
  const valorEntregas: Record<string, { semana: string; sabado: string }> = {}

  // Zonas por loja: cada campo do formulário se chama entregas_<slug>_<zona>_<dia>.
  const { data: lojasCfg } = await supabase.from('lojas').select('id, nome')
  const entregasPorLoja: { chave: string; valor: unknown }[] = []
  for (const l of lojasCfg ?? []) {
    const zonas = zonasDaLoja(l.nome)
    if (zonas.length === 0) continue
    const slug = (l.nome ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()
    const dados: Record<string, { semana?: string; sabado?: string }> = {}
    for (const z of zonas) {
      dados[z.key] = {
        semana: ((formData.get(`entregas_${slug}_${z.key}_semana`) as string) ?? '').trim(),
        sabado: ((formData.get(`entregas_${slug}_${z.key}_sabado`) as string) ?? '').trim(),
      }
    }
    entregasPorLoja.push({ chave: chaveEntregas(l.id), valor: montaEntregasLoja(l.nome, dados) })
  }
  // Petrópolis continua alimentando a chave antiga a partir do campo novo.
  const slugPet = 'petropolis'
  for (const k of ['itaipava', 'bairro', 'centro'] as const) {
    const sem = formData.get(`entregas_${slugPet}_${k}_semana`)
    const sab = formData.get(`entregas_${slugPet}_${k}_sabado`)
    if (sem != null || sab != null) {
      valorEntregas[k] = { semana: ((sem as string) ?? '').trim(), sabado: ((sab as string) ?? '').trim() }
    }
  }

  // Tolerância de diferença no retorno da troca com fornecedor (em reais).
  // Teto de R$ 1.000: acima disso a "diferença de modelo" esconderia perda real.
  const toleranciaRaw = parseFloat((formData.get('troca_tolerancia') as string) ?? '')
  const valorTrocas = {
    tolerancia_diferenca: Number.isFinite(toleranciaRaw) ? Math.min(Math.max(0, toleranciaRaw), 1000) : 100,
  }

  // Horário de funcionamento da loja (que horas abre/fecha), um por loja.
  const horariosPorLoja: { chave: string; valor: unknown }[] = []
  for (const l of lojasCfg ?? []) {
    const slug = (l.nome ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()
    const semana = formData.get(`horario_${slug}_semana`)
    const sabado = formData.get(`horario_${slug}_sabado`)
    const domingo = formData.get(`horario_${slug}_domingo`)
    if (semana == null && sabado == null && domingo == null) continue
    horariosPorLoja.push({
      chave: chaveHorario(l.id),
      valor: {
        semana: ((semana as string) ?? '').trim() || HORARIO_PADRAO.semana,
        sabado: ((sabado as string) ?? '').trim() || HORARIO_PADRAO.sabado,
        domingo: ((domingo as string) ?? '').trim() || HORARIO_PADRAO.domingo,
      },
    })
  }

  const [r1, r2, r3, r4, ...rLojas] = await Promise.all([
    supabase.from('configuracoes').upsert({ chave: 'empresa', valor: valorEmpresa }, { onConflict: 'chave' }),
    supabase.from('configuracoes').upsert({ chave: 'pdv', valor: valorPdv }, { onConflict: 'chave' }),
    supabase.from('configuracoes').upsert({ chave: 'entregas', valor: valorEntregas }, { onConflict: 'chave' }),
    supabase.from('configuracoes').upsert({ chave: 'trocas', valor: valorTrocas }, { onConflict: 'chave' }),
    ...[...entregasPorLoja, ...horariosPorLoja].map((e) => supabase.from('configuracoes').upsert({ chave: e.chave, valor: e.valor }, { onConflict: 'chave' })),
  ])

  if (r1.error) return { ok: false, erro: r1.error.message }
  if (r2.error) return { ok: false, erro: r2.error.message }
  if (r3.error) return { ok: false, erro: r3.error.message }
  if (r4.error) return { ok: false, erro: r4.error.message }
  for (const r of rLojas) if (r.error) return { ok: false, erro: r.error.message }
  return { ok: true, erro: null }
}

// Botão "Testar" da mesma aba: confere a senha digitada sem mexer em nada.
// Serve para o dono saber, na hora, qual senha o PDV vai aceitar para liberar um
// cliente bloqueado ou uma devolução fora da regra.
export async function testarSenhaLiberacao(_prev: State, formData: FormData): Promise<State> {
  await requirePermissao('usuarios')
  const senha = ((formData.get('senha_teste') as string) ?? '').trim()
  if (!senha) return { ok: false, erro: 'Digite a senha para testar.' }
  const r = await verificarSenhaLiberacao(senha)
  if (r.ok) return { ok: true, erro: null }
  return {
    ok: false,
    erro: r.motivo === 'nao_configurada'
      ? 'Ainda não existe senha de liberação cadastrada.'
      : 'Senha errada — o PDV não vai liberar com essa.',
  }
}

// Troca da senha de liberação pelo próprio dono (tela Configurações). A mesma senha
// libera devolução fora da regra E venda de cliente bloqueado.
// Guarda só o HASH scrypt — a senha em si não fica em lugar nenhum. Exige a senha
// atual para confirmar que é o dono mesmo (e não uma sessão de master deixada aberta).
export async function alterarSenhaLiberacao(_prev: State, formData: FormData): Promise<State> {
  await requirePermissao('usuarios')

  // Se a senha está travada por variável de ambiente (Vercel), trocar aqui não
  // surtiria efeito — a variável tem prioridade sobre o banco.
  if (process.env.SENHA_LIBERACAO_DEVOLUCAO) {
    return { ok: false, erro: 'A senha está travada por uma variável de ambiente (Vercel). Troque por lá, não aqui.' }
  }

  const atual = ((formData.get('senha_atual') as string) ?? '').trim()
  const nova = ((formData.get('senha_nova') as string) ?? '').trim()
  const confirma = ((formData.get('senha_confirma') as string) ?? '').trim()

  if (!atual) return { ok: false, erro: 'Digite a senha atual.' }
  if (!nova) return { ok: false, erro: 'Digite a nova senha.' }
  if (nova.length < 4) return { ok: false, erro: 'A nova senha precisa de pelo menos 4 caracteres.' }
  if (nova !== confirma) return { ok: false, erro: 'A nova senha e a confirmação não são iguais.' }

  const verificado = await verificarSenhaLiberacao(atual)
  if (!verificado.ok) {
    return {
      ok: false,
      erro: verificado.motivo === 'nao_configurada' ? 'Nenhuma senha configurada ainda — nada a trocar.' : 'Senha atual incorreta.',
    }
  }

  const supabase = await createServiceClient()
  const { error } = await supabase
    .from('configuracoes')
    .upsert({ chave: 'senha_liberacao_devolucao', valor: hashSenha(nova) }, { onConflict: 'chave' })
  if (error) return { ok: false, erro: error.message }
  return { ok: true, erro: null }
}
