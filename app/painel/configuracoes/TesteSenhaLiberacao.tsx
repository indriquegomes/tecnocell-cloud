'use client'

import { useActionState } from 'react'
import { testarSenhaLiberacao } from './actions'

// "Testar" da aba de senha: o dono digita a senha e vê na hora se o PDV aceitaria.
// Não troca nada — só confere contra o hash guardado (ou a variável de ambiente).
export function TesteSenhaLiberacao() {
  const [state, formAction, pending] = useActionState(testarSenhaLiberacao, { ok: false, erro: null })

  return (
    <form action={formAction} className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm space-y-3">
      <h3 className="text-sm font-semibold text-gray-700 border-b border-gray-100 pb-3">
        🧪 Testar a senha
      </h3>
      <p className="text-xs text-gray-400">
        Digite a senha aqui para ver se o PDV aceita. Não troca nada — só confere.
      </p>

      {state.ok && (
        <div className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
          Senha certa — o PDV vai liberar com ela.
        </div>
      )}
      {state.erro && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{state.erro}</div>
      )}

      <div className="flex flex-wrap items-end gap-3">
        <div className="flex-1 min-w-48">
          <label className="mb-1.5 block text-sm font-medium text-gray-700">Senha para testar</label>
          <input name="senha_teste" type="password" autoComplete="off" className="field" />
        </div>
        <button type="submit" disabled={pending}
          className="rounded-xl bg-gray-700 px-6 py-2.5 text-sm font-semibold text-white hover:bg-gray-800 transition disabled:opacity-60">
          {pending ? 'Testando...' : 'Testar'}
        </button>
      </div>
    </form>
  )
}
