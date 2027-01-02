#!/usr/bin/env node
// CONFERIR A SAÚDE — roda a mesma auditoria da tela Painel → Saúde e imprime o
// resultado no terminal. Só lê: nada é gravado, nada é corrigido.
//
// Serve para ver o número sem abrir o app e para comparar antes/depois de uma
// correção. A tela e este script usam a MESMA função (lib/saude-financeiro.ts),
// então divergência entre os dois é bug de um dos dois.
//
// Uso (o alias @/ é resolvido pelo loader de teste):
//   node --import ./test/alias.mjs scripts/conferir-saude.mjs
//   node --import ./test/alias.mjs scripts/conferir-saude.mjs --tudo   (inclui os "tudo certo")

import fs from 'node:fs'
import path from 'node:path'
import { registerHooks } from 'node:module'
import { createClient } from '@supabase/supabase-js'

// A auditoria importa lib/supabase/server.ts, que importa `next/headers` — só
// existe dentro do Next. Aqui a auditoria recebe o cliente pronto, então o
// módulo só precisa carregar: um stub que explode se alguém chamar de verdade.
registerHooks({
  resolve(especificador, contexto, proximo) {
    if (especificador === 'next/headers') {
      return { url: 'data:text/javascript,export function cookies(){throw new Error("next/headers fora do Next")};export function headers(){throw new Error("next/headers fora do Next")}', shortCircuit: true }
    }
    return proximo(especificador, contexto)
  },
})

const RAIZ = path.resolve(import.meta.dirname, '..')

function env() {
  const arq = path.join(RAIZ, '.env.local')
  if (!fs.existsSync(arq)) {
    console.error('Sem .env.local neste PC — rode no PC da loja.')
    process.exit(1)
  }
  const txt = fs.readFileSync(arq, 'utf8')
  const get = (k) => {
    const m = txt.match(new RegExp('^' + k + '=(.*)$', 'm'))
    return m ? m[1].trim().replace(/^["']|["']$/g, '') : ''
  }
  return { url: get('NEXT_PUBLIC_SUPABASE_URL'), key: get('SUPABASE_SERVICE_ROLE_KEY') }
}

const { url, key } = env()
if (!url || !key) {
  console.error('Falta NEXT_PUBLIC_SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY no .env.local.')
  process.exit(1)
}

const tudo = process.argv.includes('--tudo')
const supabase = createClient(url, key, { auth: { persistSession: false } })
const { auditarFinanceiro, resumo } = await import('@/lib/saude-financeiro')

const achados = await auditarFinanceiro(supabase)
const r = resumo(achados)
console.log('Saúde financeira — ' + new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }))
console.log('resumo:', JSON.stringify(r))
console.log('')

const ordem = { erro: 0, atencao: 1, ok: 2 }
const lista = [...achados].sort((a, b) => (ordem[a.gravidade] ?? 9) - (ordem[b.gravidade] ?? 9))
for (const a of lista) {
  if (a.gravidade === 'ok' && !tudo) continue
  const marca = a.gravidade === 'erro' ? '[ERRO]' : a.gravidade === 'atencao' ? '[ATEN]' : '[ ok ]'
  console.log(marca + ' ' + a.titulo + ' — ' + a.qtd + ' caso(s)' + (a.valor ? ' — R$ ' + Number(a.valor).toFixed(2) : ''))
  if (a.qtd > 0) console.log('       regra: ' + a.regra)
  if (a.qtd > 0) console.log('       fazer: ' + a.oQueFazer)
  if (a.exemplos?.length) console.log('       ex.: ' + a.exemplos.join(' · '))
}
