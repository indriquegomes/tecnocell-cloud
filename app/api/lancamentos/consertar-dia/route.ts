import { NextResponse } from 'next/server'
import { createServiceClient, fetchAll } from '@/lib/supabase/server'
import { consertoDoInstante } from '@/lib/data-pagamento'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

// Cron de MANUTENÇÃO (a cada hora): acha lançamento gravado com `data_pagamento` em
// 00:00:00 — sinal de DATE numa coluna de instante, que em São Paulo aparece como 21h
// do DIA ANTERIOR — e regrava o meio-dia do mesmo dia.
//
// Por que este caminho existe em vez de um trigger no banco: `finalizar_venda` e a
// baixa de fiado gravam `::date` dentro de RPC (SQL), e corrigir lá exige colar SQL no
// Editor. Aqui a correção é só de DADO, roda sozinha e não toca em valor, status, forma
// nem em caixa — a única coluna alterada é `data_pagamento`, e somente quando a hora é
// exatamente meia-noite (linha que precisa).
//
// Idempotente: linha já corrigida sai do filtro para sempre. Janela de 5 dias cobre a
// semana que ainda aparece em tela e em fechamento, sem varrer histórico fechado.
const JANELA_DIAS = 5

export async function GET(req: Request) {
  // Mesma proteção dos outros crons: só roda com o segredo (Vercel manda o header).
  const segredo = process.env.CRON_SECRET
  if (segredo) {
    const autorizado = req.headers.get('authorization') === `Bearer ${segredo}`
    if (!autorizado) return new NextResponse('forbidden', { status: 401 })
  }

  const supabase = await createServiceClient()
  const desde = new Date(Date.now() - JANELA_DIAS * 24 * 60 * 60 * 1000).toISOString()

  // `fetchAll` pagina de 1000 em 1000 com `order('id')` — o PostgREST corta em 1000 e
  // devolve as MAIS ANTIGAS, então uma leitura só deixaria linha de fora sem aviso.
  let linhas: { id: string; data_pagamento: string | null }[]
  try {
    linhas = await fetchAll<{ id: string; data_pagamento: string | null }>((from, to) =>
      supabase.from('lancamentos')
        .select('id, data_pagamento')
        .not('data_pagamento', 'is', null)
        .gte('data_pagamento', desde)
        .order('id')
        .range(from, to),
    )
  } catch (e) {
    return NextResponse.json({ ok: false, erro: String((e as Error).message).slice(0, 160) }, { status: 500 })
  }

  const corrigir: { id: string; antes: string; depois: string }[] = []
  for (const linha of linhas) {
    const novo = consertoDoInstante(linha.data_pagamento)
    if (novo) corrigir.push({ id: linha.id, antes: String(linha.data_pagamento), depois: novo })
  }
  if (!corrigir.length) return NextResponse.json({ ok: true, corrigidas: 0, lidas: linhas.length })

  let ok = 0
  for (const c of corrigir) {
    const { error: erroUpd } = await supabase
      .from('lancamentos')
      .update({ data_pagamento: c.depois, updated_at: new Date().toISOString() })
      .eq('id', c.id)
      .eq('data_pagamento', c.antes)
    if (erroUpd) console.error('conserto data_pagamento falhou em', c.id, '-', erroUpd.message)
    else ok++
  }
  console.log(`conserto data_pagamento: ${ok} de ${corrigir.length} linhas (janela ${JANELA_DIAS} dias)`)
  return NextResponse.json({ ok: true, corrigidas: ok, lidas: linhas.length })
}
