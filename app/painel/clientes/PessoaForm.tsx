'use client'

import { useState } from 'react'
import Link from 'next/link'
import { criarPessoa, editarPessoa } from './actions'
import { SubmitButton } from '@/components/SubmitButton'
import { CampoDinheiro } from '@/components/CampoDinheiro'
import { PoliticaCadastro } from './politica'

const ESTADOS = ['AC','AL','AM','AP','BA','CE','DF','ES','GO','MA','MG','MS','MT','PA','PB','PE','PI','PR','RJ','RN','RO','RR','RS','SC','SE','SP','TO']
const TIPOS: [string, string][] = [
  ['cliente', 'Cliente'], ['fornecedor', 'Fornecedor'], ['ambos', 'Cliente e Fornecedor'],
  ['tecnico', 'Técnico'], ['transportadora', 'Transportadora'], ['vendedor', 'Vendedor'],
]
const ORIGENS = ['Indicação', 'Instagram', 'Facebook', 'Google', 'Passou na loja', 'Cliente antigo', 'Outro']
// Formas de pagamento que um fornecedor pode aceitar + tipos de chave Pix
const FORMAS_PAGAMENTO = ['Pix', 'Boleto', 'TED', 'Dinheiro', 'Cartão']
const TIPOS_CHAVE = ['CPF', 'CNPJ', 'E-mail', 'Celular', 'Aleatória']

type Tabela = { id: string; nome: string }
type Vendedor = { id: string; nome: string }
export type PessoaEdit = {
  id: string; nome: string; nome_fantasia: string | null; tipo: string; pessoa_fisica: boolean
  cpf_cnpj: string | null; rg: string | null; data_nascimento: string | null; email: string | null
  telefone: string | null; celular: string | null; cep: string | null; endereco: string | null
  numero: string | null; complemento: string | null; bairro: string | null; cidade: string | null
  estado: string | null; tabela_preco_id: string | null; limite_credito: number | null
  rotina_pagamento?: string | null
  nao_vender?: boolean | null; nao_vender_motivo?: string | null
  bloqueado_venda?: boolean | null
  aviso_nota?: string | null
  permite_fiado?: boolean | null
  chave_pix?: string | null; tipo_chave_pix?: string | null
  formas_pagamento?: string[] | null; forma_padrao?: string | null
  vendedor_id: string | null; origem: string | null; observacoes: string | null
}

export function PessoaForm({ tabelas, vendedores, editando, podeCredito = true, fotoAtualUrl }: { tabelas: Tabela[]; vendedores: Vendedor[]; editando?: PessoaEdit; podeCredito?: boolean; fotoAtualUrl?: string | null }) {
  const action = editando ? editarPessoa.bind(null, editando.id) : criarPessoa

  // Endereço é controlado p/ a busca de CEP conseguir preencher
  const [cep, setCep] = useState(editando?.cep ?? '')
  const [endereco, setEndereco] = useState(editando?.endereco ?? '')
  const [bairro, setBairro] = useState(editando?.bairro ?? '')
  const [cidade, setCidade] = useState(editando?.cidade ?? '')
  const [estado, setEstado] = useState(editando?.estado ?? '')
  const [buscandoCep, setBuscandoCep] = useState(false)
  const [tipo, setTipo] = useState(editando?.tipo ?? 'cliente')
  const [formas, setFormas] = useState<string[]>(editando?.formas_pagamento ?? [])

  async function buscarCep() {
    const num = cep.replace(/\D/g, '')
    if (num.length !== 8) return
    setBuscandoCep(true)
    try {
      const r = await fetch(`https://viacep.com.br/ws/${num}/json/`)
      const d = await r.json()
      if (!d.erro) {
        setEndereco(d.logradouro || '')
        setBairro(d.bairro || '')
        setCidade(d.localidade || '')
        setEstado(d.uf || '')
      }
    } catch { /* silencioso — preenche na mão */ }
    setBuscandoCep(false)
  }

  return (
    <form action={action} className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm space-y-6">
      {/* Política de cadastro — texto que o cliente aceita ao ser cadastrado */}
      <PoliticaCadastro />

      {/* Identificação */}
      <div>
        <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-gray-400">Identificação</h3>
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-sm font-medium text-gray-700">Nome / Razão Social *</label>
            <input name="nome" required defaultValue={editando?.nome ?? ''} className="field" placeholder="Nome completo ou razão social" />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-gray-700">Nome fantasia (PJ)</label>
            <input name="nome_fantasia" defaultValue={editando?.nome_fantasia ?? ''} className="field" placeholder="Como a empresa é conhecida" />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-gray-700">Rótulo (tipo) *</label>
            <select name="tipo" value={tipo} onChange={(e) => setTipo(e.target.value)} className="field">
              {TIPOS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-gray-700">Pessoa</label>
            <select name="pessoa_fisica" defaultValue={String(editando?.pessoa_fisica ?? true)} className="field">
              <option value="true">Física</option>
              <option value="false">Jurídica</option>
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-gray-700">CPF / CNPJ</label>
            <input name="cpf_cnpj" defaultValue={editando?.cpf_cnpj ?? ''} className="field" placeholder="000.000.000-00" />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-gray-700">RG</label>
            <input name="rg" defaultValue={editando?.rg ?? ''} className="field" placeholder="00.000.000-0" />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-gray-700">Data de nascimento</label>
            <input name="data_nascimento" type="date" defaultValue={editando?.data_nascimento ?? ''} className="field" />
          </div>
          {/* Foto de comprovação (técnico/lojista) — opcional. Vai pro bucket privado. */}
          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-sm font-medium text-gray-700">
              Foto de comprovação <span className="font-normal text-gray-400">(técnico/lojista — opcional)</span>
            </label>
            <div className="flex items-center gap-3">
              {fotoAtualUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={fotoAtualUrl} alt="Foto do cliente" className="h-16 w-16 shrink-0 rounded-lg border border-gray-200 object-cover" />
              )}
              <input name="foto" type="file" accept="image/*" capture="environment"
                className="block w-full text-sm text-gray-600 file:mr-3 file:rounded-lg file:border-0 file:bg-blue-50 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-blue-700 hover:file:bg-blue-100" />
            </div>
            <p className="mt-1 text-[11px] text-gray-400">Foto do rosto com documento ou da fachada/loja. {fotoAtualUrl ? 'Enviar uma nova substitui a atual.' : ''}</p>
          </div>
        </div>
      </div>

      {/* Contato */}
      <div>
        <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-gray-400">Contato</h3>
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-sm font-medium text-gray-700">Telefone fixo</label>
            <input name="telefone" defaultValue={editando?.telefone ?? ''} className="field" placeholder="(24) 3333-3333" />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-gray-700">Celular / WhatsApp</label>
            <input name="celular" defaultValue={editando?.celular ?? ''} className="field" placeholder="(24) 99999-9999" />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-sm font-medium text-gray-700">E-mail</label>
            <input name="email" type="email" defaultValue={editando?.email ?? ''} className="field" placeholder="email@exemplo.com" />
          </div>
        </div>
      </div>

      {/* Endereço */}
      <div>
        <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-gray-400">Endereço</h3>
        <div className="grid gap-5 sm:grid-cols-6">
          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-sm font-medium text-gray-700">CEP</label>
            <div className="relative">
              <input name="cep" value={cep} onChange={(e) => setCep(e.target.value)} onBlur={buscarCep}
                className="field" placeholder="00000-000" />
              {buscandoCep && <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-gray-400">buscando…</span>}
            </div>
            <p className="mt-1 text-[11px] text-gray-400">Preenche o endereço sozinho</p>
          </div>
          <div className="sm:col-span-3">
            <label className="mb-1.5 block text-sm font-medium text-gray-700">Endereço</label>
            <input name="endereco" value={endereco} onChange={(e) => setEndereco(e.target.value)} className="field" placeholder="Rua / Avenida" />
          </div>
          <div className="sm:col-span-1">
            <label className="mb-1.5 block text-sm font-medium text-gray-700">Número</label>
            <input name="numero" defaultValue={editando?.numero ?? ''} className="field" placeholder="123" />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-sm font-medium text-gray-700">Complemento</label>
            <input name="complemento" defaultValue={editando?.complemento ?? ''} className="field" placeholder="Apto, sala, fundos…" />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-sm font-medium text-gray-700">Bairro</label>
            <input name="bairro" value={bairro} onChange={(e) => setBairro(e.target.value)} className="field" />
          </div>
          <div className="sm:col-span-1">
            <label className="mb-1.5 block text-sm font-medium text-gray-700">Cidade</label>
            <input name="cidade" value={cidade} onChange={(e) => setCidade(e.target.value)} className="field" />
          </div>
          <div className="sm:col-span-1">
            <label className="mb-1.5 block text-sm font-medium text-gray-700">Estado</label>
            <select name="estado" value={estado} onChange={(e) => setEstado(e.target.value)} className="field">
              <option value="">—</option>
              {ESTADOS.map((uf) => <option key={uf} value={uf}>{uf}</option>)}
            </select>
          </div>
        </div>
      </div>

      {/* Comercial */}
      <div>
        <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-gray-400">Comercial</h3>
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-sm font-medium text-gray-700">Tabela de preço <span className="text-red-500">*</span></label>
            <select name="tabela_preco_id" defaultValue={editando ? (editando.tabela_preco_id ?? '__padrao__') : ''} required className="field">
              <option value="" disabled>Selecione a tabela...</option>
              <option value="__padrao__">Preço Padrão</option>
              {tabelas.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
            </select>
            <p className="mt-1 text-[11px] text-gray-400">Qual tabela este cliente usa — define o preço pra ele no PDV e no WhatsApp</p>
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-gray-700">Rotina de pagamento do fiado</label>
            <select name="rotina_pagamento" defaultValue={editando?.rotina_pagamento ?? ''} className="field">
              <option value="">— sem combinado —</option>
              <option value="fim_do_dia">🕕 Paga no fim do dia</option>
              <option value="semanal">📅 Acerta toda semana</option>
              <option value="quinzenal">🗓️ Acerta na quinzena</option>
              <option value="mensal">📆 Acerta no mês</option>
            </select>
            <p className="mt-1 text-[11px] text-gray-400">Aparece no crediário do PDV — o balcão sabe que o saldo é normal.</p>
          </div>
          {podeCredito ? (
            <div>
              <label className="mb-1.5 block text-sm font-medium text-gray-700">Limite de crédito (fiado) R$</label>
              <CampoDinheiro name="limite_credito" defaultValue={Number(editando?.limite_credito ?? 0)} />
            </div>
          ) : (
            <div>
              <label className="mb-1.5 block text-sm font-medium text-gray-400">Limite de crédito (fiado) R$</label>
              <input disabled value={Number(editando?.limite_credito ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} className="field bg-gray-100 text-gray-400" />
              <p className="mt-1 text-[11px] text-gray-400">Seu cargo não pode alterar o limite.</p>
            </div>
          )}
          {/* Cliente problemático. Antes isso era digitado NO NOME ("TATIANA (NÃO
              VENDER)"), o que sujava a busca e sumia se alguém digitasse minúsculo.
              AVISA no PDV, não bloqueia — travar o balcão com cliente na frente é pior. */}
          <div className="sm:col-span-2 rounded-xl border border-gray-200 bg-gray-50/60 p-3">
            <label className="flex items-center gap-2 text-sm font-medium text-gray-700">
              {/* hidden + checkbox: o form lê com getAll() e checa se veio '1' —
                  com fd.get() pegaria sempre o hidden e nunca marcaria. */}
              <input type="hidden" name="nao_vender" value="0" />
              <input type="checkbox" name="nao_vender" value="1" defaultChecked={!!editando?.nao_vender}
                className="h-4 w-4 rounded border-gray-300 text-red-600 focus:ring-red-500" />
              ⚠️ Aviso interno (só a equipe vê)
            </label>
            <input name="nao_vender_motivo" defaultValue={editando?.nao_vender_motivo ?? ''}
              placeholder="Motivo (ex: deve R$ 55 — cobrar antes de vender)"
              className="field mt-2 text-sm" />
            <p className="mt-1 text-[11px] text-gray-400">
              O PDV mostra o aviso em destaque ao escolher este cliente (não impede a venda no balcão).
              Bloqueia compra pelo App. Edite/apague quando o problema for resolvido.
            </p>
            {/* BLOQUEIO de verdade, separado do aviso: aqui a venda não sai. Fica logo
                abaixo do aviso para ninguém marcar "bloqueado" achando que é o aviso. */}
            <div className="mt-3 rounded-lg border-2 border-red-300 bg-red-50 p-3">
              <label className="flex items-center gap-2 text-sm font-semibold text-red-800">
                <input type="hidden" name="bloqueado_venda" value="0" />
                <input type="checkbox" name="bloqueado_venda" value="1" defaultChecked={!!editando?.bloqueado_venda}
                  className="h-4 w-4 rounded border-red-300 text-red-700 focus:ring-red-500" />
                🚫 Bloquear a venda (não deixa comprar nada)
              </label>
              <p className="mt-1 text-[11px] text-red-700">
                Diferente do aviso: o PDV <b>recusa</b> a venda deste cliente. Só sai com a
                <b> senha de liberação da loja</b> (Lojas → Editar → senha de desconto), e cada
                liberação fica registrada com o nome de quem liberou e a venda. Motivo: o mesmo
                campo acima. Desmarque quando a pendência for resolvida.
              </p>
            </div>
          </div>

          {/* Aviso que SAI NO CUPOM/NOTA (o cliente vê). Separado do aviso interno:
              o cupom é entregue ao cliente e não pode carregar mensagem interna. */}
          <div className="sm:col-span-2 rounded-xl border border-gray-200 bg-gray-50/60 p-3">
            <label className="block text-sm font-medium text-gray-700">📄 Aviso na nota de venda (o cliente vê)</label>
            <input name="aviso_nota" defaultValue={editando?.aviso_nota ?? ''}
              placeholder="Ex: Entregar na TRICELL curso · Só receber diante do pagamento"
              className="field mt-2 text-sm" />
            <p className="mt-1 text-[11px] text-gray-400">Sai impresso no cupom/nota. Sem mensagem interna (dívida/cobrança) — o cliente lê.</p>
          </div>

          <div className="sm:col-span-2 rounded-xl border border-gray-200 bg-gray-50/60 p-3">
            <label className="flex items-center gap-2 text-sm font-medium text-gray-700">
              <input type="hidden" name="permite_fiado" value="0" />
              <input type="checkbox" name="permite_fiado" value="1" defaultChecked={!!editando?.permite_fiado}
                className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500" />
              🤝 Permite vender no fiado (Crédito Loja)
            </label>
            <p className="mt-1 text-[11px] text-gray-400">Só quem tem esta caixa marcada consegue comprar fiado. Os outros são bloqueados no PDV.</p>
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-gray-700">Vendedor responsável</label>
            <select name="vendedor_id" defaultValue={editando?.vendedor_id ?? ''} className="field">
              <option value="">—</option>
              {vendedores.map((v) => <option key={v.id} value={v.id}>{v.nome}</option>)}
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-gray-700">Origem (como conheceu)</label>
            <select name="origem" defaultValue={editando?.origem ?? ''} className="field">
              <option value="">—</option>
              {ORIGENS.map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
          </div>
        </div>
      </div>

      {/* Pagamento (fornecedor) — só aparece pra fornecedor/ambos. Chave Pix é obrigatória. */}
      {(tipo === 'fornecedor' || tipo === 'ambos') && (
        <div>
          <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-gray-400">Pagamento (Fornecedor)</h3>
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-gray-700">Chave Pix <span className="text-red-500">*</span></label>
              <input name="chave_pix" required defaultValue={editando?.chave_pix ?? ''} className="field" placeholder="Cole a chave Pix do fornecedor" />
              <p className="mt-1 text-[11px] text-gray-400">É por aqui que você paga o fornecedor.</p>
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-gray-700">Tipo da chave</label>
              <select name="tipo_chave_pix" defaultValue={editando?.tipo_chave_pix ?? ''} className="field">
                <option value="">—</option>
                {TIPOS_CHAVE.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-sm font-medium text-gray-700">Formas de pagamento aceitas</label>
              <div className="flex flex-wrap gap-2">
                {FORMAS_PAGAMENTO.map((f) => (
                  <label key={f} className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50">
                    <input type="checkbox" name="formas_pagamento" value={f} checked={formas.includes(f)}
                      onChange={(e) => setFormas(e.target.checked ? [...formas, f] : formas.filter((x) => x !== f))}
                      className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500" />
                    {f}
                  </label>
                ))}
              </div>
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-gray-700">Forma padrão</label>
              <select name="forma_padrao" defaultValue={editando?.forma_padrao ?? ''} className="field">
                <option value="">—</option>
                {FORMAS_PAGAMENTO.map((f) => <option key={f} value={f}>{f}</option>)}
              </select>
              <p className="mt-1 text-[11px] text-gray-400">Já vem marcada na hora de pagar.</p>
            </div>
          </div>
        </div>
      )}

      {/* Observações */}
      <div>
        <label className="mb-1.5 block text-sm font-medium text-gray-700">Observações</label>
        <textarea name="observacoes" rows={3} defaultValue={editando?.observacoes ?? ''} className="field" placeholder="Anotações sobre o cliente…" />
      </div>

      <div className="flex gap-3 pt-1">
        <SubmitButton pendingText="Salvando..." className="rounded-xl bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 transition">
          {editando ? 'Salvar Alterações' : 'Salvar'}
        </SubmitButton>
        <Link href="/painel/clientes" className="rounded-xl border border-gray-200 px-6 py-2.5 text-sm font-medium text-gray-600 hover:bg-gray-50 transition">
          Cancelar
        </Link>
      </div>
    </form>
  )
}
