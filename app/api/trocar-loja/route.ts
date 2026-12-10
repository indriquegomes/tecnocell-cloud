import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/supabase/server'
import { lojasDoUsuario } from '@/lib/lojas-usuario'

// Troca a loja ATIVA da sessão gravando o cookie `tc_loja_ativa`.
// Rota (e não server action) de propósito: server action não consegue gravar
// cookie de forma confiável na Vercel — aqui a resposta JSON carrega o Set-Cookie.
//
// A loja pedida tem que estar entre as OPERÁVEIS do usuário. Antes a rota gravava
// qualquer id: bastava um POST para um atendente restrito a Teresópolis "virar"
// Petrópolis — e, como toda escrita de estoque/caixa confere a loja ativa, o cookie
// forjado furava todas as travas de loja.
export async function POST(request: NextRequest) {
  let lojaId = ''
  try {
    const body = await request.json()
    lojaId = typeof body?.loja_id === 'string' ? body.loja_id : ''
  } catch { /* body sem JSON válido → lojaId fica vazio */ }

  if (!lojaId) return NextResponse.json({ ok: false, erro: 'loja não informada' }, { status: 400 })

  let usuario: { id: string } | null = null
  try { usuario = await requireAuth() } catch { usuario = null }
  if (!usuario) return NextResponse.json({ ok: false, erro: 'sem sessão' }, { status: 401 })

  const { operaveis } = await lojasDoUsuario().catch(() => ({ operaveis: [] as { id: string }[] }))
  if (!operaveis.some((l) => l.id === lojaId)) {
    return NextResponse.json({ ok: false, erro: 'loja não permitida para este usuário' }, { status: 403 })
  }

  const res = NextResponse.json({ ok: true })
  res.cookies.set('tc_loja_ativa', lojaId, {
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
    sameSite: 'lax',
  })
  return res
}
