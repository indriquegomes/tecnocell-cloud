// A conta de devolução nasce PAGA, e a RPC grava `data_pagamento` como DATE
// (`(now() at time zone 'America/Sao_Paulo')::date`). Em coluna timestamptz isso vira
// MEIA-NOITE UTC, que em São Paulo é 21h do DIA ANTERIOR — a conta diz que o dinheiro
// saiu um dia antes de ter saído, e Caixa e Financeiro passam a ler dias diferentes.
//
// Aqui ficam as duas peças que o app usa para acertar isso sem depender de trigger no
// banco: reconhecer a hora "00:00:00" (sinal de DATE em coluna de instante) e devolver
// o meio-dia de São Paulo do MESMO dia.

/** "2026-12-02" → instante de meio-dia em São Paulo (o dia não anda em nenhum fuso). */
export function meioDiaSP(dia: string): string {
  return `${String(dia).slice(0, 10)}T12:00:00-03:00`
}

/** true quando o instante está exatamente em 00:00:00 — sinal de DATE gravado em timestamptz. */
export function precisaMeioDia(instante: string | null | undefined): boolean {
  return !!instante && String(instante).slice(11, 19) === '00:00:00'
}

/**
 * Conserto de uma linha já gravada: se o instante está em 00:00:00, devolve o meio-dia
 * de São Paulo do MESMO dia; se não precisa, devolve null (quem chama não escreve).
 *
 * Existe para o cron de manutenção, porque há caminhos que gravam `::date` dentro de
 * RPC do banco (venda e fiado) e a correção lá exigiria colar SQL no Editor.
 */
export function consertoDoInstante(instante: string | null | undefined): string | null {
  if (!precisaMeioDia(instante)) return null
  return meioDiaSP(String(instante).slice(0, 10))
}
