'use client'

// O PDF é o print do navegador (o dono escolhe "Salvar como PDF"): o app não
// carrega biblioteca de PDF. A barra da tela some no papel pelo print:hidden.
export function BotaoPdf() {
  return (
    <button type="button" onClick={() => window.print()}
      className="rounded-lg bg-[#F47920] px-4 py-2 text-sm font-semibold text-white hover:brightness-95 transition">
      ⬇️ Salvar em PDF / Imprimir
    </button>
  )
}
