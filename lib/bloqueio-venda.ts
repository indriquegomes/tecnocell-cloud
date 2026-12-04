// CLIENTE BLOQUEADO PARA COMPRA — o PDV recusa a venda até liberar pela senha.
//
// Duas coisas parecidas e diferentes:
//   `nao_vender`      → tarja de AVISO no PDV, a venda continua
//   `bloqueado_venda` → a venda NÃO conclui; só a senha de liberação da loja
//                       (`lojas.senha_desconto`) libera, e a liberação fica em
//                       `bloqueios_liberados` com quem liberou.
//
// Função pura de propósito: o teste roda sem banco (test/bloqueio-venda.test.ts).

export type ClienteBloqueio = {
  bloqueado?: boolean | null
  /** motivo escrito na ficha (`pessoas.nao_vender_motivo`) */
  motivo?: string | null
}

/**
 * Devolve a mensagem que impede a venda, ou null quando pode vender.
 * @param liberado já veio com a senha de liberação da loja conferida no servidor
 */
export function erroClienteBloqueado(cliente: ClienteBloqueio | null | undefined, liberado: boolean): string | null {
  if (!cliente?.bloqueado) return null
  if (liberado) return null
  const motivo = (cliente.motivo ?? '').trim()
  return `Cliente BLOQUEADO para compra${motivo ? `: ${motivo}` : ''}. `
    + 'A venda só sai com a senha de liberação da loja — e fica registrado quem liberou.'
}
