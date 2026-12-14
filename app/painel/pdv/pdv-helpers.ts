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

type LinhaCarrinho = { produto_id: string | null; preco_unitario: number; quantidade: number }

// Linha do carrinho com o que a venda casada precisa saber além do preço: qual
// promoção está escolhida na linha e se o vendedor pôs desconto manual nela.
export type LinhaCombo = LinhaCarrinho & { promoSel?: string; desconto_valor?: number | null }

const centavos = (v: number) => Math.round(v * 100) / 100

// Venda casada (conjunto): o preço é do CONJUNTO, não da peça. O número de
// conjuntos completos no carrinho é a MENOR quantidade entre os produtos do
// conjunto — 3 cabos + 5 carregadores = 3 conjuntos, e os 2 carregadores que
// sobram continuam no preço de tabela. A faixa (quantidade_minima) conta
// CONJUNTOS: 10 conjuntos = 10 cabos + 10 carregadores. O desconto de cada linha
// é proporcional ao preço dela dentro do conjunto, e a sobra de arredondamento vai
// para a última linha — assim a soma das linhas fecha no preço do conjunto ao
// centavo (ratear cada linha por conta própria erra 1 centavo em preço quebrado).
export function descontosCombo(promo: PromoInfo, linhas: LinhaCarrinho[]): Record<string, number> {
  const combo = [...new Set(promo.combo ?? [])]  // itens_promocao não tem unique: repetido dobrava a base
  if (combo.length < 2 || !promo.faixas || promo.faixas.length === 0) return {}
  const qtd: Record<string, number> = {}
  const preco: Record<string, number> = {}
  for (const l of linhas) {
    if (!l.produto_id || !combo.includes(l.produto_id)) continue
    qtd[l.produto_id] = (qtd[l.produto_id] ?? 0) + l.quantidade
    if (preco[l.produto_id] == null) preco[l.produto_id] = l.preco_unitario
  }
  const conjuntos = Math.min(...combo.map((id) => qtd[id] ?? 0))
  if (!(conjuntos >= 1)) return {}
  const base = combo.reduce((s, id) => s + (preco[id] ?? 0), 0)
  const precoConjunto = precoFaixa(promo.faixas, conjuntos)
  // Conjunto não pode sair mais caro que as peças soltas (tabela de preço do
  // cliente pode já estar abaixo da faixa): sem desconto.
  if (precoConjunto == null || base <= precoConjunto) return {}
  const total = centavos(conjuntos * (base - precoConjunto))
  const out: Record<string, number> = {}
  let dado = 0
  combo.forEach((id, i) => {
    if (i === combo.length - 1) {
      // sobra do arredondamento para a última linha: as anteriores são arredondadas
      // PARA BAIXO, então a sobra é sempre ≥ 0 e a soma fecha exatamente no total.
      out[id] = centavos(Math.max(0, total - dado))
    } else {
      const descontoUnitario = (preco[id] ?? 0) * (1 - precoConjunto / base)
      out[id] = Math.floor(Math.min(qtd[id] ?? 0, conjuntos) * descontoUnitario * 100) / 100
      dado = centavos(dado + out[id])
    }
  })
  return out
}

// Conjunto vigente do carrinho: a venda casada é FEITA ou NÃO É FEITA, nunca pela
// metade. Só vale quando todos os produtos do conjunto estão no carrinho, nenhum
// deles está com desconto manual e nenhum está fixado em outra promoção — sem isso
// a fatia que sobra numa linha vira desconto solto e o par sai abaixo do preço do
// conjunto (desconto manual de R$ 1,00 no cabo: 1,30 + 17,16 = 18,46 num par de
// 19,00). Um conjunto só: dois conjuntos que dividem uma peça contariam a mesma
// peça duas vezes, então vale o de maior desconto.
export function comboVigente(
  promos: PromoInfo[], linhas: LinhaCombo[],
): { promo: PromoInfo; shares: Record<string, number> } | null {
  let melhor: { promo: PromoInfo; shares: Record<string, number>; total: number } | null = null
  const vistos = new Set<string>()
  for (const promo of promos) {
    if (promo.tipo !== 'venda_casada' || !promo.combo || promo.combo.length < 2 || vistos.has(promo.id)) continue
    vistos.add(promo.id)
    const membros = [...new Set(promo.combo)].map((id) => linhas.find((l) => l.produto_id === id))
    if (membros.some((m) => !m || m.quantidade < 1)) continue
    if (membros.some((m) => m!.desconto_valor != null)) continue
    if (membros.some((m) => m!.promoSel != null && m!.promoSel !== 'auto' && m!.promoSel !== promo.id)) continue
    const shares = descontosCombo(promo, linhas)
    const total = Object.values(shares).reduce((s, v) => s + v, 0)
    if (total > 0 && (!melhor || total > melhor.total)) melhor = { promo, shares, total }
  }
  return melhor ? { promo: melhor.promo, shares: melhor.shares } : null
}

// Desconto que uma promoção dá para uma linha (preço base + quantidade).
// grupoQtd = quantidade total do grupo no carrinho (usado só no tipo progressivo).
// linhas/produtoId só a venda casada usa: o desconto dela depende do carrinho inteiro.
export function descontoDaPromo(
  promo: PromoInfo, base: number, qtd: number, grupoQtd?: number,
  linhas?: LinhaCarrinho[], produtoId?: string | null,
): number {
  if (promo.tipo === 'valor_direto' && promo.preco_promocional != null && base > promo.preco_promocional) {
    return qtd * (base - promo.preco_promocional)
  }
  if (promo.tipo === 'progressivo' && promo.faixas && promo.faixas.length > 0) {
    const preco = precoFaixa(promo.faixas, grupoQtd ?? qtd)
    if (preco != null && base > preco) return qtd * (base - preco)
  }
  if (promo.tipo === 'venda_casada') {
    if (!linhas || !produtoId) return 0
    return descontosCombo(promo, linhas)[produtoId] ?? 0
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
  if (p.tipo === 'venda_casada') {
    // o preço é do conjunto: mostrar a menor faixa ajuda o vendedor a explicar
    const menor = p.faixas && p.faixas.length > 0
      ? p.faixas.reduce((a, f) => (f.quantidade_minima < a.quantidade_minima ? f : a))
      : null
    return menor ? `${p.nome} · conjunto a ${brl(menor.preco)}` : `${p.nome} · conjunto`
  }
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
