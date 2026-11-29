'use client'

// Acesso a dado do PDV pelo navegador. Extraído de PDVClient.tsx em 29/11/2026.
// Continua do lado do cliente de propósito: o token fica no cookie e é lido aqui.

import { createClient } from '@/lib/supabase/client'

// Lê o access token do navegador (cookie httpOnly:false). Fonte confiável de auth
// para server actions — cookies() vem vazio em server actions na Vercel.
export const supabaseBrowser = createClient()

export async function authToken(): Promise<string> {
  const { data } = await supabaseBrowser.auth.getSession()
  return data.session?.access_token ?? ''
}

// Pré-carregamento por GET (não por server action). O Next serializa server actions,
// então o catálogo/clientes do mount prendiam na fila tudo que a menina fizesse nos
// primeiros segundos (o F9 custava 7,6s em vez de 2,5s). GET roda em paralelo.
export async function getJSON<T>(url: string): Promise<T> {
  const r = await fetch(url, {
    headers: { authorization: 'Bearer ' + (await authToken()) },
    cache: 'no-store',
  })
  if (!r.ok) throw new Error(await r.text())
  return r.json() as Promise<T>
}
