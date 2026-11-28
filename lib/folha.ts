// Cálculos de folha (CLT): FGTS, INSS, férias e 13º.
// INSS = tabela PROGRESSIVA por faixa (cada faixa paga a sua alíquota).
// Tabela 2025/2026 — se o governo mudar, troca aqui (ou vira config).

const TETO_INSS = 8157.41

const FAIXAS_INSS = [
  { ate: 1518.0, aliquota: 0.075 },
  { ate: 2793.88, aliquota: 0.09 },
  { ate: 4190.83, aliquota: 0.12 },
  { ate: TETO_INSS, aliquota: 0.14 },
]

export function calcINSS(salario: number): number {
  const s = Math.min(Math.max(0, salario), TETO_INSS)
  let total = 0
  let anterior = 0
  for (const f of FAIXAS_INSS) {
    if (s > f.ate) {
      total += (f.ate - anterior) * f.aliquota
      anterior = f.ate
    } else {
      total += (s - anterior) * f.aliquota
      return total
    }
  }
  return total
}

export const calcFGTS = (salario: number) => Math.max(0, salario) * 0.08
export const calcFerias = (salario: number) => Math.max(0, salario) / 12
export const calcDecimoTerceiro = (salario: number) => Math.max(0, salario) / 12

// Custo mensal CLT = salario + vale transporte + FGTS + INSS + férias (1/12) + 13º (1/12).
export function custoMensalCLT(salario: number, valeTransporte: number) {
  const fgts = calcFGTS(salario)
  const inss = calcINSS(salario)
  const ferias = calcFerias(salario)
  const decimoTerceiro = calcDecimoTerceiro(salario)
  const total = Math.max(0, salario) + Math.max(0, valeTransporte) + fgts + inss + ferias + decimoTerceiro
  return { fgts, inss, ferias, decimoTerceiro, total }
}

// ── Deduplicação do botão "Gerar folha" ──────────────────────────────
//
// O salário é obrigação MENSAL: a conta do mês nasce UMA vez. Comparar só o dia
// do vencimento (o que era antes) deixava conviver a folha manual
// ("Salário novembro/2026 — X", venc 30/11) com a gerada pelo botão (venc 28/11)
// — o salário era contado em dobro (11/2026: Leticia, Rodrigo, Vitória e Maria
// Julia). A regra certa olha o MÊS: se as linhas 'Salários' do mês (qualquer
// vencimento, status diferente de cancelado) já somam o salário do cadastro, o
// mês está coberto. Semanais e adiantamentos parciais NÃO bloqueiam — só a soma
// que fecha o salário prova que a conta mensal já existe.

/** Primeiro dia do mês de uma data YYYY-MM-DD. */
export function inicioDoMes(iso: string): string {
  return iso.slice(0, 7) + '-01'
}

/** Último dia do mês de uma data YYYY-MM-DD. */
export function fimDoMes(iso: string): string {
  const [ano, mes] = iso.split('-').map(Number)
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate()
  return `${iso.slice(0, 7)}-${String(ultimo).padStart(2, '0')}`
}

/** A soma das linhas do mês chegou ao salário do cadastro? */
export function salarioJaCoberto(somaDoMes: number, salario: number): boolean {
  return Math.round(somaDoMes * 100) >= Math.round(salario * 100)
}
