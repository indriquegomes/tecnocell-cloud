// Horário de funcionamento da loja — o que o bot responde quando perguntam
// "que horas abre", "horário da loja", "funciona no sábado".
//
// Padrão da casa (dono, 21/12/2026): Segunda a Sexta 08h às 19h, Sábado 08h às 17h,
// Domingo fechado — vale para as duas lojas. Editável por loja na tela Configurações
// (`configuracoes` chave `horario:<loja_id>`), e o bot lê de lá.
import type { createServiceClient } from '@/lib/supabase/server'

type SB = Awaited<ReturnType<typeof createServiceClient>>

export type HorarioLoja = { semana: string; sabado: string; domingo: string }

export const HORARIO_PADRAO: HorarioLoja = {
  semana: '08h às 19h',
  sabado: '08h às 17h',
  domingo: 'fechado',
}

export const chaveHorario = (lojaId: string) => `horario:${lojaId}`

export async function lerHorarioLoja(supabase: SB, lojaId: string): Promise<HorarioLoja> {
  const { data } = await supabase.from('configuracoes').select('valor')
    .eq('chave', chaveHorario(lojaId)).maybeSingle()
  const v = (data?.valor ?? {}) as Partial<HorarioLoja>
  return {
    semana: (v.semana ?? HORARIO_PADRAO.semana).trim(),
    sabado: (v.sabado ?? HORARIO_PADRAO.sabado).trim(),
    domingo: (v.domingo ?? HORARIO_PADRAO.domingo).trim(),
  }
}

export function textoHorario(h: HorarioLoja): string {
  const linhas = ['🕒 HORÁRIO DE FUNCIONAMENTO', '']
  if (h.semana) linhas.push(`Segunda a Sexta: ${h.semana}`)
  if (h.sabado) linhas.push(`Sábado: ${h.sabado}`)
  if (h.domingo) linhas.push(`Domingo: ${h.domingo}`)
  return linhas.join('\n').trim()
}
