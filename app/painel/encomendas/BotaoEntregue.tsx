'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { marcarEntregue } from './actions'

// Cliente levou a peça: tira a encomenda do aviso do vendedor e começa a contar o mês
// de carência para ela sair das telas.
export function BotaoEntregue({ id }: { id: string }) {
  const router = useRouter()
  const [salvando, setSalvando] = useState(false)
  return (
    <button type="button" disabled={salvando}
      onClick={async () => {
        if (!confirm('Confirmar que o cliente levou a peça?')) return
        setSalvando(true)
        await marcarEntregue(id)
        setSalvando(false)
        router.refresh()
      }}
      className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 transition">
      ✓ Entregue
    </button>
  )
}
