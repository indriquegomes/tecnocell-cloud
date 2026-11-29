'use client'

// Modal "Novo Cliente" do PDV — cadastro rápido sem sair da venda.
// Extraído do PDVClient em 29/11/2026. Só apresentação: o formulário, o CEP e o
// salvamento continuam no pai e chegam por props.

import { Spinner } from '@/components/Spinner'
import { PoliticaCadastro } from '../clientes/politica'
import type { TabelaPreco } from './pdv-tipos'

export function ModalNovoCliente({ onFechar, fotoPreview, onFoto, nome, setNome, cpf, setCpf, rg, setRg, tel, setTel, nasc, setNasc, email, setEmail, cep, setCep, buscarCep, buscandoCep, uf, setUf, numero, setNumero, logradouro, setLogradouro, cidade, setCidade, bairro, setBairro, complemento, setComplemento, tabela, setTabela, tabelas, salvando, onSalvar }: {
  onFechar: () => void
  fotoPreview: string | null
  onFoto: (f: File | null) => void
  nome: string
  setNome: (v: string) => void
  cpf: string
  setCpf: (v: string) => void
  rg: string
  setRg: (v: string) => void
  tel: string
  setTel: (v: string) => void
  nasc: string
  setNasc: (v: string) => void
  email: string
  setEmail: (v: string) => void
  cep: string
  setCep: (v: string) => void
  buscarCep: () => void
  buscandoCep: boolean
  uf: string
  setUf: (v: string) => void
  numero: string
  setNumero: (v: string) => void
  logradouro: string
  setLogradouro: (v: string) => void
  cidade: string
  setCidade: (v: string) => void
  bairro: string
  setBairro: (v: string) => void
  complemento: string
  setComplemento: (v: string) => void
  tabela: string
  setTabela: (v: string) => void
  tabelas: TabelaPreco[]
  salvando: boolean
  onSalvar: () => void
}) {
  return (
    <div className="animate-fade-in fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
      <div className="flex max-h-[92vh] w-full max-w-lg flex-col rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-gray-100 px-6 py-4">
          <h3 className="text-base font-bold text-gray-900">Novo Cliente</h3>
          <button type="button" onClick={onFechar} className="text-lg text-gray-400 hover:text-gray-600">✕</button>
        </div>
        <div className="space-y-4 overflow-y-auto px-6 py-5">
          {/* Foto circular no topo (Escolher imagem) */}
          <label className="mx-auto flex w-fit cursor-pointer flex-col items-center gap-1.5">
            <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-full border-2 border-dashed border-gray-300 bg-gray-50 transition hover:border-[#1B6CA8]">
              {fotoPreview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={fotoPreview} alt="Foto do cliente" className="h-full w-full object-cover" />
              ) : (
                <svg className="h-10 w-10 text-gray-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                </svg>
              )}
            </div>
            <span className="text-xs font-semibold text-[#1B6CA8]">{fotoPreview ? 'Trocar imagem' : 'Escolher imagem'}</span>
            <input type="file" accept="image/*" capture="environment" className="hidden"
              onChange={(e) => onFoto(e.target.files?.[0] ?? null)} />
          </label>
          <p className="-mt-1 text-center text-[11px] text-gray-400">Foto de comprovação (técnico/lojista) — opcional</p>

          <PoliticaCadastro compacto />

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500">Nome *</label>
            <input value={nome} onChange={(e) => setNome(e.target.value)} autoFocus placeholder="Nome do cliente"
              className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500">CPF / CNPJ</label>
              <input value={cpf} onChange={(e) => setCpf(e.target.value)} placeholder="000.000.000-00"
                className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500">RG</label>
              <input value={rg} onChange={(e) => setRg(e.target.value)} placeholder="00.000.000-0"
                className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500">Telefone</label>
              <input value={tel} onChange={(e) => setTel(e.target.value)} placeholder="(24) 99999-9999"
                className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500">Nascimento</label>
              <input type="date" value={nasc} onChange={(e) => setNasc(e.target.value)}
                className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500">E-mail</label>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email@exemplo.com"
              className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
          </div>

          {/* Endereço (CEP autopreenche) */}
          <div className="grid grid-cols-6 gap-3">
            <div className="col-span-3">
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500">CEP</label>
              <div className="relative">
                <input value={cep} onChange={(e) => setCep(e.target.value)} onBlur={buscarCep} placeholder="00000-000"
                  className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
                {buscandoCep && <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-gray-400">buscando…</span>}
              </div>
            </div>
            <div className="col-span-1">
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500">UF</label>
              <input value={uf} onChange={(e) => setUf(e.target.value.toUpperCase().slice(0, 2))} placeholder="RJ"
                className="w-full rounded-xl border border-gray-200 px-2 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div className="col-span-2">
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500">Número</label>
              <input value={numero} onChange={(e) => setNumero(e.target.value)} placeholder="123"
                className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500">Logradouro</label>
            <input value={logradouro} onChange={(e) => setLogradouro(e.target.value)} placeholder="Rua / Avenida"
              className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500">Cidade</label>
              <input value={cidade} onChange={(e) => setCidade(e.target.value)}
                className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500">Bairro</label>
              <input value={bairro} onChange={(e) => setBairro(e.target.value)}
                className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500">Complemento</label>
              <input value={complemento} onChange={(e) => setComplemento(e.target.value)} placeholder="Apto, sala…"
                className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500">Tabela de preço</label>
            <select value={tabela} onChange={(e) => setTabela(e.target.value)}
              className="w-full rounded-xl border border-gray-200 px-2 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
              <option value="">Padrão</option>
              {tabelas.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
            </select>
          </div>

          <button type="button" disabled={salvando || !nome.trim()} onClick={onSalvar}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 py-3 text-sm font-bold text-white transition hover:bg-blue-700 disabled:opacity-50">
            {salvando && <Spinner />}{salvando ? 'Salvando…' : 'Cadastrar e usar na venda'}
          </button>
        </div>
      </div>
    </div>
  )
}
