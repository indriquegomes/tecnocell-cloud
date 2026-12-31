// IMPRIMIR / ABRIR LINK SEM DEPENDER DE window.open.
//
// Em 30 e 31/12/2026 a tela Saúde registrou "window.open is not a function" no PDV e em
// Relatórios, em Chrome do balcão: um bloqueio/extensão do navegador apaga a função, e
// aí o cupom e o relatório não saíam — a ação caía como promessa sem tratamento.
//
// Aqui a impressão tenta o popup (que é o certo para 2ª via) e, se window.open não
// existir ou o popup for barrado, cai num iframe oculto. O link externo (WhatsApp) usa
// um <a target=_blank> quando não há window.open, e por último navega na mesma aba.
//
// Só DOM do navegador: nada de import, para rodar em componente cliente.

type Janela = { open?: ((url?: string, alvo?: string, recursos?: string) => Window | null) } | null | undefined

export function temWindowOpen(win: unknown): boolean {
  return typeof (win as Janela)?.open === 'function'
}

function imprimirNoIframe(html: string): boolean {
  if (typeof document === 'undefined') return false
  const iframe = document.createElement('iframe')
  Object.assign(iframe.style, { position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: '0' })
  document.body.appendChild(iframe)
  const doc = iframe.contentWindow?.document
  if (!doc) { iframe.remove(); return false }
  doc.open(); doc.write(html); doc.close()
  let feito = false
  const imprimir = () => {
    if (feito) return
    feito = true
    try { iframe.contentWindow?.focus(); iframe.contentWindow?.print() } catch { /* ignora */ }
    setTimeout(() => iframe.remove(), 2000)
  }
  iframe.onload = () => setTimeout(imprimir, 300)
  setTimeout(imprimir, 1200)
  return true
}

/** Abre o HTML e manda imprimir: popup quando dá, iframe oculto quando não dá. */
export function imprimirHtml(html: string, opts?: { largura?: number; altura?: number }): boolean {
  try {
    if (typeof window !== 'undefined' && temWindowOpen(window)) {
      const recursos = opts ? `width=${opts.largura ?? 420},height=${opts.altura ?? 700}` : undefined
      const w = window.open('', '_blank', recursos)
      if (w) {
        w.document.write(html); w.document.close()
        setTimeout(() => { try { w.focus(); w.print() } catch { /* ignorado */ } }, 300)
        return true
      }
    }
  } catch { /* cai no iframe */ }
  return imprimirNoIframe(html)
}

/** Imprime sempre pelo iframe oculto (não depende de gesto do clique, não é bloqueado). */
export function imprimirNoIframeOculto(html: string): boolean {
  return imprimirNoIframe(html)
}

/** Abre link externo sem quebrar quando window.open não existe. */
export function abrirLinkExterno(url: string): void {
  try {
    if (typeof window !== 'undefined' && temWindowOpen(window)) {
      const w = window.open(url, '_blank')
      if (w) return
    }
  } catch { /* segue para o <a> */ }
  try {
    if (typeof document !== 'undefined') {
      const a = document.createElement('a')
      a.href = url
      a.target = '_blank'
      a.rel = 'noopener noreferrer'
      document.body.appendChild(a)
      a.click()
      a.remove()
      return
    }
  } catch { /* segue para navegar */ }
  try { if (typeof window !== 'undefined') window.location.href = url } catch { /* desiste */ }
}
