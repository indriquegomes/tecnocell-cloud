import { formatBRL } from '@/lib/utils'

// ESCADA DE PREÇO — regra do dono (29/12/2026):
//
//   custo → ATACADO1 → ATACADO2 → VAREJO
//
// Cada degrau tem que ficar ACIMA do anterior e o custo abaixo de todos. Não há
// porcentagem como régua: só ordem. Quebra de escada só se explica por uma das
// razões de MOTIVOS_ESCADA (promoção, queima de estoque, venda casada, desconto
// para cliente ou os 40% da tela sem garantia); fora disso é preço errado, e o
// lançamento trava — só o dono passa, com a senha de liberação.
//
// A MESMA condição está na view `v_produto_precos_escada` (migration
// 2026-12-29-escada-preco-explicacoes.sql), que serve só de filtro barato para a
// lista do aviso. Quem diz QUAL degrau furou, e o texto que o dono lê, é este
// arquivo. Mexeu aqui? Mexa na view.
//
// Preço zero/ausente conta como "não informado" e fica de fora da conta: cadastro
// novo nasce com as tabelas vazias e travar ali impediria a peça de existir.
export type Degraus = {
  custo?: number | null
  atacado1?: number | null
  atacado2?: number | null
  varejo?: number | null
}

export type ChaveProblema =
  | 'tabela_1_no_custo'
  | 'varejo_no_custo'
  | 'tabela_2_abaixo_da_1'
  | 'varejo_abaixo_da_2'

export interface ProblemaEscada {
  chave: ChaveProblema
  texto: string
}

const numero = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) && n > 0 ? n : null
}

export function problemasDaEscada(d: Degraus): ProblemaEscada[] {
  const custo = numero(d.custo)
  const a1 = numero(d.atacado1)
  const a2 = numero(d.atacado2)
  const ve = numero(d.varejo)
  const out: ProblemaEscada[] = []
  if (custo === null) return out // sem custo não há como dizer que dá prejuízo

  if (a1 !== null && a1 <= custo) {
    out.push({
      chave: 'tabela_1_no_custo',
      texto: `Tabela 1 em ${formatBRL(a1)} está no custo ou abaixo dele (custo ${formatBRL(custo)}).`,
    })
  }
  if (ve !== null && ve <= custo) {
    out.push({
      chave: 'varejo_no_custo',
      texto: `Varejo em ${formatBRL(ve)} está no custo ou abaixo dele (custo ${formatBRL(custo)}).`,
    })
  }
  if (a1 !== null && a2 !== null && a2 < a1) {
    out.push({
      chave: 'tabela_2_abaixo_da_1',
      texto: `Tabela 2 em ${formatBRL(a2)} ficou abaixo da tabela 1, que é ${formatBRL(a1)}.`,
    })
  }
  if (a2 !== null && ve !== null && ve < a2) {
    out.push({
      chave: 'varejo_abaixo_da_2',
      texto: `Varejo em ${formatBRL(ve)} ficou abaixo da tabela 2, que é ${formatBRL(a2)}.`,
    })
  }
  return out
}

export const problemasTexto = (problemas: ProblemaEscada[]): string => problemas.map((p) => p.texto).join(' ')

/** A escada está em ordem? (usado como porteiro do cadastro e da tabela de preço) */
export const escadaEmOrdem = (d: Degraus): boolean => problemasDaEscada(d).length === 0

// Razões que a estoquista pode usar para explicar uma peça fora da escada.
export const MOTIVOS_ESCADA = [
  { id: 'promocao', label: 'Promoção' },
  { id: 'queima_estoque', label: 'Queima de estoque' },
  { id: 'venda_casada', label: 'Venda casada' },
  { id: 'desconto_cliente', label: 'Desconto para cliente' },
  { id: 'desconto_40_tela_sem_garantia', label: 'Desconto de 40% — tela sem garantia' },
] as const

// Registro do preço salvo fora da escada com a senha do dono. Não é opção da
// estoquista na tela: nasce só quando o dono libera.
export const MOTIVO_LIBERADO_PELO_DONO = 'liberado_pelo_dono'

export function motivoEscadaLabel(id: string | null | undefined): string {
  if (!id) return ''
  if (id === MOTIVO_LIBERADO_PELO_DONO) return 'Liberado pelo dono'
  return MOTIVOS_ESCADA.find((m) => m.id === id)?.label ?? id
}
