/**
 * Qual rascunho de PDV (guardado no `sessionStorage` da aba) deve voltar ao abrir a tela.
 *
 * A chave leva o operador E a loja, porque o PDV só enxerga a loja ativa do seletor do
 * topo: trocar de loja não pode transformar o rascunho da outra loja em "rascunho
 * inválido" (era o que travava a tela) nem trazer para a loja errada um carrinho com
 * depósito e tabela de preço de outra loja.
 *
 * Função pura: quem chama entrega a leitura do armazenamento. Ver
 * `test/rascunho-pdv.test.ts`.
 */

export type RascunhoLido =
  | { tipo: 'ok'; chave: string; antiga: boolean; dado: Record<string, unknown> }
  | { tipo: 'corrompido' }
  | { tipo: 'outraLoja'; loja: string }
  | { tipo: 'vazio' }

/** Chave do rascunho de um operador numa loja. */
export const chaveRascunho = (userId: string, loja: string) => `pdv_rascunho_v1:${userId}:${loja}`

/** Chave antiga (uma só por operador, antes de a chave levar a loja). Migrada ao ler. */
export const chaveRascunhoAntiga = (userId: string) => `pdv_rascunho_v1:${userId}`

function rascunhoValido(r: unknown): r is Record<string, unknown> {
  const d = r as Record<string, unknown> | null
  return !!d && d.v === 1 && Array.isArray(d.carrinho) && Array.isArray(d.pagamentos)
    && Array.isArray(d.pessoas) && Array.isArray(d.produtos)
}

export function escolherRascunho(
  userId: string,
  idsVisiveis: string[],
  ler: (chave: string) => string | null,
): RascunhoLido {
  const candidatas = [...idsVisiveis.map((id) => chaveRascunho(userId, id)), chaveRascunhoAntiga(userId)]
  let escolhido: { chave: string; dado: Record<string, unknown> } | null = null
  let maisNovo = -1
  let corrompido = false
  let outraLoja: string | null = null

  for (const chave of candidatas) {
    const texto = ler(chave)
    if (!texto) continue
    let r: unknown = null
    try { r = JSON.parse(texto) } catch { r = null }
    if (!rascunhoValido(r)) { corrompido = true; continue }
    const loja = String(r.lojaId ?? '')
    // Rascunho de loja que não está na tela: fica guardado para quando a loja voltar.
    if (!idsVisiveis.includes(loja)) { outraLoja = loja; continue }
    // Com mais de uma loja na tela (master), vale o rascunho mexido por último.
    const quando = Number.isFinite(Number(r.atualizadoEm)) ? Number(r.atualizadoEm) : 0
    if (quando > maisNovo) { maisNovo = quando; escolhido = { chave, dado: r } }
  }

  if (escolhido) {
    return { tipo: 'ok', chave: escolhido.chave, antiga: escolhido.chave === chaveRascunhoAntiga(userId), dado: escolhido.dado }
  }
  if (corrompido) return { tipo: 'corrompido' }
  if (outraLoja !== null) return { tipo: 'outraLoja', loja: outraLoja }
  return { tipo: 'vazio' }
}
