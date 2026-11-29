// Funções puras e constantes do PDV. Extraído de PDVClient.tsx em 29/11/2026:
// nenhuma delas usa estado, tela ou rede — entra valor, sai valor. Por isso é
// seguro testar e mexer sem tocar no fluxo da venda.

import { formatBRL } from '@/lib/utils'
import type { PromoInfo } from './page'

// "Desconto" aparece junto das formas de recebimento porque é ali que a Maria Eduarda Kappler da Silva procura,
// mas NÃO é forma de pagamento: não entra dinheiro, ele abate a dívida. Id falso pra
// não colidir com nenhuma forma real do banco.
export const DESCONTO_ID = '__desconto__'
export const AVISO_CUSTO = 'Tabela CUSTO é somente consulta. Selecione uma tabela de venda.'
// Vale-crédito no recebimento de fiado: mesmo raciocínio do desconto — não é
// uma "forma" da tabela formas_pagamento sendo escolhida ali, é uma ação
// diferente (debita o saldo do cliente em vez de mandar pro caixa).
export const VALE_RECEB_ID = '__vale_receb__'

// Preço unitário de uma faixa progressiva conforme a quantidade TOTAL do grupo.
// Pega a maior faixa cujo mínimo já foi atingido. Nenhuma atingida = sem desconto.
export function precoFaixa(faixas: { quantidade_minima: number; preco: number }[], totalQtd: number): number | null {
  let melhor: number | null = null
  let maiorMin = -1
  for (const f of faixas) {
    if (totalQtd >= f.quantidade_minima && f.quantidade_minima > maiorMin) { maiorMin = f.quantidade_minima; melhor = f.preco }
  }
  return melhor
}

// Desconto que uma promoção dá para uma linha (preço base + quantidade).
// grupoQtd = quantidade total do grupo no carrinho (usado só no tipo progressivo).
export function descontoDaPromo(promo: PromoInfo, base: number, qtd: number, grupoQtd?: number): number {
  if (promo.tipo === 'valor_direto' && promo.preco_promocional != null && base > promo.preco_promocional) {
    return qtd * (base - promo.preco_promocional)
  }
  if (promo.tipo === 'progressivo' && promo.faixas && promo.faixas.length > 0) {
    const preco = precoFaixa(promo.faixas, grupoQtd ?? qtd)
    if (preco != null && base > preco) return qtd * (base - preco)
  }
  if (promo.tipo === 'leve_x_pague_y' && promo.x && promo.y) {
    const grupos = Math.floor(qtd / promo.x)
    return grupos * (promo.x - promo.y) * base
  }
  if (promo.tipo === 'acima_x_pague_y' && promo.x && promo.valor != null && qtd >= promo.x && base > promo.valor) {
    return qtd * (base - promo.valor)
  }
  return 0
}

// Rótulo curto da promoção para o seletor do carrinho
export function labelPromo(p: PromoInfo): string {
  const brl = (v: number) => formatBRL(v)
  if (p.tipo === 'valor_direto' && p.preco_promocional != null) return `${p.nome} · ${brl(p.preco_promocional)}`
  if (p.tipo === 'progressivo') return `${p.nome} · por quantidade`
  if (p.tipo === 'leve_x_pague_y') return `${p.nome} · Leve ${p.x} Pague ${p.y}`
  if (p.tipo === 'acima_x_pague_y') return `${p.nome} · ${p.x}+ a ${brl(p.valor ?? 0)}`
  return p.nome
}

export function iconeForma(nome: string) {
  const n = nome.toLowerCase()
  if (n.includes('pix')) return '💠'
  if (n.includes('dinheiro')) return '💵'
  if (n.includes('fiado') || n.includes('crédito loja') || n.includes('credito loja')) return '🤝'
  // antes do cartão: "Vale Crédito" contém "crédito" e cairia como 💳
  if (n.includes('vale')) return '🎟️'
  if (n.includes('débito') || n.includes('debito') || n.includes('crédito') || n.includes('credito')) return '💳'
  return '•'
}
