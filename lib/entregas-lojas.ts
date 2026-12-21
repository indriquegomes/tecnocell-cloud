// Horários de entrega que o bot do WhatsApp responde. UM JOGO POR LOJA.
//
// Teresópolis e Petrópolis têm bairros/regiões diferentes (Cidade/Interior/Guapimirim
// em Teresópolis; Itaipava/Bairro/Centro em Petrópolis), e a régua de horário é
// própria de cada uma. Ficam em `configuracoes`, chave `entregas:<loja_id>`, e são
// editados na tela Configurações → "Horários de entrega".
//
// A chave antiga `entregas` (só Petrópolis, sem loja) continua valendo como
// fallback: é o que o bot antigo (`run.mjs`) lê.
import type { createServiceClient } from '@/lib/supabase/server'

type SB = Awaited<ReturnType<typeof createServiceClient>>

export type ZonasPorLoja = { slug: string; nome: string; zonas: { key: string; label: string }[] }

// Chave da zona é o identificador do campo no formulário (sem acento, minúsculo).
export const ZONAS_LOJA: ZonasPorLoja[] = [
  {
    slug: 'teresopolis',
    nome: 'Teresópolis',
    zonas: [
      { key: 'cidade', label: 'Cidade' },
      { key: 'interior', label: 'Interior' },
      { key: 'guapimirim', label: 'Guapimirim' },
    ],
  },
  {
    slug: 'petropolis',
    nome: 'Petrópolis',
    zonas: [
      { key: 'itaipava', label: 'Itaipava' },
      { key: 'bairro', label: 'Bairro' },
      { key: 'centro', label: 'Centro' },
    ],
  },
]

export const chaveEntregas = (lojaId: string) => `entregas:${lojaId}`

export type EntregasLoja = {
  zonas: { key: string; label: string; semana: string; sabado: string }[]
}

// Qual jogo de zonas a loja usa. Loja desconhecida não tem entrega cadastrada.
export function zonasDaLoja(nomeLoja: string | null | undefined): { key: string; label: string }[] {
  const normal = (nomeLoja ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()
  return ZONAS_LOJA.find((z) => normal.includes(z.slug))?.zonas ?? []
}

export function montaEntregasLoja(
  nomeLoja: string | null | undefined,
  dados: Record<string, { semana?: string; sabado?: string }>,
): EntregasLoja {
  return {
    zonas: zonasDaLoja(nomeLoja).map((z) => ({
      key: z.key,
      label: z.label,
      semana: (dados[z.key]?.semana ?? '').trim(),
      sabado: (dados[z.key]?.sabado ?? '').trim(),
    })),
  }
}

/** Lê o que está gravado para a loja (chave por loja; se não houver, cai no antigo). */
export async function lerEntregasLoja(supabase: SB, lojaId: string): Promise<EntregasLoja['zonas']> {
  const { data } = await supabase.from('configuracoes').select('valor')
    .eq('chave', chaveEntregas(lojaId)).maybeSingle()
  const valor = data?.valor as EntregasLoja | null
  if (valor?.zonas?.length) return valor.zonas
  return []
}
