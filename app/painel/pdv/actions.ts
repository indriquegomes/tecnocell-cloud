'use server'

import { registrarNoCaixa } from '@/lib/caixa'
import { categoriaDoDesconto, rotuloMotivoDesconto } from '@/lib/desconto-fiado'
import { createServiceClient, fetchAll, requirePermissao, permissoesEfetivas } from '@/lib/supabase/server'
import { temPermissao } from '@/lib/permissoes'
import { logAtividade } from '@/lib/log-atividade'
import { hojeSP } from '@/lib/utils'
import { sincronizarEstoqueML } from '@/lib/mercado-livre'
import { aplicaBusca } from '@/lib/busca-produtos'
import { ehCategoriaPelicula, ehTela, palavrasModelo, peliculaServeParaTela, pontuacaoModelo } from '@/lib/brinde'
import { erroClienteBloqueado } from '@/lib/bloqueio-venda'
import { verificarSenhaLiberacao } from '@/lib/senha-liberacao'
import type { BrindeOpcao, BrindesDoCarrinho } from '@/lib/brinde'
import { formaFoiEscolhida } from '@/lib/formas-pagamento'
import { erroDepositoDaVenda } from '@/lib/pdv-deposito'
import { lojaAtivaDoCookie } from '@/lib/lojas-usuario'
import { ehCompensacao } from '@/lib/formas-pagamento'
import { contaDaForma as contaDaFormaComum } from '@/lib/conta-da-forma'
import { carregarPedidoAppPDV, finalizarPedidoAppPDV } from '../pedidos-app/actions'
import { marcarEntreguePelaVenda } from '@/lib/encomendas'

// Itens de UMA tabela de preço, sob demanda (o PDV não embute mais os 45k itens
// de todas as tabelas — carrega só a escolhida). Ordena por id p/ paginação estável.
export async function buscarItensTabela(
  accessToken: string,
  tabelaId: string,
): Promise<{ produto_id: string; preco: number; quantidade_minima: number | null }[]> {
  await requirePermissao('pdv', accessToken)
  const supabase = await createServiceClient()
  return fetchAll<{ produto_id: string; preco: number; quantidade_minima: number | null }>(
    (from, to) => supabase.from('itens_tabela_preco')
      .select('produto_id, preco, quantidade_minima')
      .eq('tabela_id', tabelaId).order('id').range(from, to),
  )
}

// tira acento + minúscula (igual ao casaBusca do client) pra bater com busca_norm/nome_norm
function semAcentoServ(s: string): string {
  return s.normalize('NFD').split('').filter((c) => { const n = c.charCodeAt(0); return n < 768 || n > 879 }).join('').toLowerCase()
}

export type ProdutoPDV = {
  id: string; nome: string; preco: number; codigo: string | null; marca: string | null
  categoria: string | null; descricao: string | null; imagem_url: string | null
  controla_serie: boolean; prateleira: string | null; estoquePorDeposito: Record<string, number>
  promocao_top20: boolean
}

// Busca de produto SOB DEMANDA (o PDV não embute mais os 7.983 produtos no HTML).
// Cada palavra do termo tem que aparecer em busca_norm (nome+código+marca, sem acento).
// Retorna também os IMEIs em estoque dos produtos serializados encontrados.
// linha do supabase → ProdutoPDV (usado na busca e no catálogo completo)
function mapRowToProdutoPDV(p: Record<string, unknown>): ProdutoPDV {
  const linhas = (p.estoque as { deposito_id: string; quantidade: number }[] | null) ?? []
  const estoquePorDeposito: Record<string, number> = {}
  for (const e of linhas) estoquePorDeposito[e.deposito_id] = (estoquePorDeposito[e.deposito_id] ?? 0) + e.quantidade
  return {
    id: p.id as string, nome: p.nome as string, preco: p.preco as number, codigo: p.codigo as string | null,
    marca: p.marca as string | null, categoria: (p.categoria as string | null) ?? null,
    descricao: (p.descricao as string | null) ?? null, imagem_url: (p.imagem_url as string | null) ?? null,
    // IMEI/SÉRIE DESLIGADO (decisão do dono, 04/11/2026): o PDV não trabalha mais
    // com número de série. Forçado false aqui, no único lugar que monta o produto
    // pro PDV, pra nenhuma tela pedir IMEI de novo — sem mexer nos dados antigos.
    controla_serie: false, prateleira: (p.prateleira as string | null) ?? null,
    estoquePorDeposito,
    // peça da promoção TOP 20: preço já baixo, sem desconto (aviso no PDV)
    promocao_top20: p.promocao_top20 === true,
  }
}

const SEL_PRODUTO_PDV = 'id, nome, preco, codigo, marca, categoria, descricao, imagem_url, controla_serie, prateleira, promocao_top20, estoque(deposito_id, quantidade)'

// Catálogo completo, leve, pra busca 100% LOCAL no PDV (instantânea, sem rede por tecla).
// Paginado com fetchAll pra não bater no cap de 1000 do PostgREST.
export async function carregarCatalogoPDV(accessToken: string): Promise<ProdutoPDV[]> {
  await requirePermissao('pdv', accessToken)
  const supabase = await createServiceClient()
  const rows = await fetchAll<Record<string, unknown>>(
    (from, to) => supabase.from('produtos').select(SEL_PRODUTO_PDV).eq('ativo', true).order('nome').range(from, to),
  )
  return rows.map(mapRowToProdutoPDV)
}

export async function buscarProdutosPDV(
  accessToken: string,
  termo: string,
): Promise<{ produtos: ProdutoPDV[]; series: Record<string, Record<string, string[]>> }> {
  await requirePermissao('pdv', accessToken)
  const t = termo.trim()
  if (t.length < 1) return { produtos: [], series: {} }
  const supabase = await createServiceClient()
  const palavras = semAcentoServ(t).replace(/[,()%]/g, ' ').split(/\s+/).filter(Boolean).slice(0, 6)
  if (palavras.length === 0) return { produtos: [], series: {} }

  // preco_custo vem junto pro PDV poder avisar quando o item está saindo abaixo do
  // custo. Achamos 177 produtos nessa situação (20/07) — a venda dava prejuízo e
  // ninguém via, porque nada na tela indicava.
  const sel = 'id, nome, preco, preco_custo, codigo, marca, categoria, descricao, imagem_url, controla_serie, prateleira, promocao_top20, estoque(deposito_id, quantidade)'
  let q = supabase.from('produtos').select(sel).eq('ativo', true)
  q = aplicaBusca(q, 'busca_norm', palavras)
  let { data, error } = await q.order('nome').limit(60)
  // Fallback se a migration do busca_norm ainda não rodou: busca por nome/código/marca
  // (com acento). Depois de rodar a migration, o caminho de cima (sem acento) assume.
  if (error && (error.code === '42703' || error.message?.includes('busca_norm'))) {
    let f = supabase.from('produtos').select(sel).eq('ativo', true)
    for (const w of palavras) f = f.or(`nome.ilike.%${w}%,codigo.ilike.%${w}%,marca.ilike.%${w}%`)
    ;({ data } = await f.order('nome').limit(60))
  }

  const produtos: ProdutoPDV[] = (data ?? []).map(mapRowToProdutoPDV)

  // IMEIs em estoque só dos serializados encontrados: { produto_id: { deposito_id: [serie] } }
  const series: Record<string, Record<string, string[]>> = {}
  const idsSerie = produtos.filter((p) => p.controla_serie).map((p) => p.id)
  if (idsSerie.length > 0) {
    const { data: ser } = await supabase.from('numeros_serie')
      .select('produto_id, deposito_id, serie').eq('status', 'em_estoque').in('produto_id', idsSerie).order('serie')
    for (const s of (ser ?? []) as { produto_id: string; deposito_id: string; serie: string }[]) {
      if (!s.produto_id || !s.deposito_id) continue
      ;(series[s.produto_id] ??= {})[s.deposito_id] ??= []
      series[s.produto_id][s.deposito_id].push(s.serie)
    }
  }
  return { produtos, series }
}

export type PessoaPDV = {
  id: string; nome: string; cpf_cnpj: string | null; telefone: string | null
  endereco: string | null; bairro: string | null; cidade: string | null
  estado: string | null; cep: string | null; tabela_preco_id: string | null
  nao_vender: boolean | null; nao_vender_motivo: string | null
  /** opcional: o select antigo (sem a migration 2026-12-04) não traz esta coluna */
  bloqueado_venda?: boolean | null
  aviso_nota: string | null
}

// Campos do cliente no PDV. O select novo pede `bloqueado_venda`, que só existe com a
// migration 2026-12-04 aplicada. `fetchAll` engole o erro da consulta e devolve lista
// vazia — sem a rede de segurança abaixo, esquecer de colar o SQL APAGARIA a busca de
// cliente do PDV inteira, sem mensagem nenhuma. Por isso: lista vazia → tenta o select
// antigo (sem a coluna) em vez de deixar o balcão sem cliente.
const SEL_CLIENTE_PDV = 'id, nome, cpf_cnpj, telefone, endereco, bairro, cidade, estado, cep, tabela_preco_id, nao_vender, nao_vender_motivo, bloqueado_venda, aviso_nota'
const SEL_CLIENTE_PDV_ANTIGO = 'id, nome, cpf_cnpj, telefone, endereco, bairro, cidade, estado, cep, tabela_preco_id, nao_vender, nao_vender_motivo, aviso_nota'

// Busca de cliente SOB DEMANDA (não embute mais as 2.397 pessoas no HTML).
// Só dígitos → CPF/CNPJ/telefone; senão cada palavra em nome_norm (sem acento).
// Pré-carrega TODOS os clientes (leve) UMA vez ao abrir o PDV → a busca de cliente
// fica 100% LOCAL, instantânea, sem rede por tecla (era o "Buscando..." que travava).
// Mesmo padrão do catálogo de produtos. ~2.5k clientes, paginado.
export async function carregarClientesPDV(accessToken: string): Promise<PessoaPDV[]> {
  await requirePermissao('pdv', accessToken)
  const supabase = await createServiceClient()
  // o select vem por variável (novo × antigo), então o PostgREST não infere o tipo da
  // linha: o cast só religa o resultado ao PessoaPDV que a consulta devolve.
  const lista = async (campos: string): Promise<PessoaPDV[]> => {
    const bruto = await fetchAll(
      (from, to) => supabase.from('pessoas').select(campos)
        .eq('ativo', true).in('tipo', ['cliente', 'ambos']).order('nome').range(from, to),
    )
    return bruto as unknown as PessoaPDV[]
  }
  const rows = await lista(SEL_CLIENTE_PDV)
  // banco sem a coluna nova: devolve vazio. Cai pro select antigo (PDV continua de pé).
  return rows.length ? rows : lista(SEL_CLIENTE_PDV_ANTIGO)
}

export async function buscarClientesPDV(accessToken: string, termo: string): Promise<PessoaPDV[]> {
  await requirePermissao('pdv', accessToken)
  const raw = termo.trim()
  if (raw.length < 1) return []
  const supabase = await createServiceClient()
  const busca = async (campos: string) => {
    let q = supabase.from('pessoas').select(campos).eq('ativo', true).in('tipo', ['cliente', 'ambos'])
    const digitos = raw.replace(/\D/g, '')
    const soDigitos = digitos.length >= 4 && /^[\d.\-/()\s]+$/.test(raw)
    if (soDigitos) {
      q = q.or(`cpf_cnpj.ilike.%${digitos}%,telefone.ilike.%${digitos}%,celular.ilike.%${digitos}%`)
    } else {
      const palavras = semAcentoServ(raw).replace(/[,()%]/g, ' ').split(/\s+/).filter(Boolean).slice(0, 6)
      if (palavras.length === 0) return []
      for (const w of palavras) q = q.ilike('nome_norm', `%${w}%`)
    }
    const { data } = await q.order('nome').limit(30)
    return (data ?? []) as unknown as PessoaPDV[]
  }
  const achados = await busca(SEL_CLIENTE_PDV)
  return achados.length ? achados : busca(SEL_CLIENTE_PDV_ANTIGO)
}

// Situação de fiado do cliente: quanto já deve (lancamentos a receber pendentes,
// ligados por NOME) e o limite cadastrado. Serve pro vendedor decidir se estende mais fiado.
export async function buscarFiadoCliente(
  accessToken: string,
  pessoaId: string,
): Promise<{ limite: number; devendo: number; disponivel: number; permite_fiado: boolean }> {
  await requirePermissao('pdv', accessToken)
  const supabase = await createServiceClient()
  const { data: pessoa } = await supabase
    .from('pessoas').select('nome, limite_credito, permite_fiado').eq('id', pessoaId).maybeSingle()
  if (!pessoa) return { limite: 0, devendo: 0, disponivel: 0, permite_fiado: false }
  const limite = Number(pessoa.limite_credito) || 0
  const { data: lancs } = await supabase
    .from('lancamentos').select('valor, valor_pago')
    .eq('tipo', 'receber').eq('status', 'pendente').eq('pessoa_nome', pessoa.nome)
  const devendo = (lancs ?? []).reduce((s, l) => s + ((Number(l.valor) || 0) - (Number(l.valor_pago) || 0)), 0)
  return { limite, devendo, disponivel: limite > 0 ? limite - devendo : 0, permite_fiado: !!(pessoa as { permite_fiado?: boolean }).permite_fiado }
}

// Confere a senha de desconto da loja no servidor (a senha nunca vai pro cliente).
// Loja SEM senha cadastrada não libera nada — senha vazia aceitava qualquer texto
// (foi o buraco achado em 23/11: 41% passava com qualquer senha).
export async function validarSenhaDesconto(lojaId: string, senha: string): Promise<boolean> {
  const supabase = await createServiceClient()
  const { data } = await supabase.from('lojas').select('senha_desconto').eq('id', lojaId).maybeSingle()
  const esperada = (data?.senha_desconto ?? '').trim()
  return !!esperada && senha.trim() === esperada
}

// Confere a SENHA DE LIBERAÇÃO (a mesma das devoluções, guardada como hash) para o
// PDV saber, na hora, se a venda de um cliente bloqueado pode sair. A conferência que
// vale é sempre a de `finalizarVenda`; esta aqui só evita chegar no resumo com erro.
export async function validarSenhaLiberacao(senha: string): Promise<{ ok: boolean; motivo: 'nao_configurada' | 'errada' | null }> {
  await requirePermissao('pdv')
  const r = await verificarSenhaLiberacao(senha.trim())
  return r.ok ? { ok: true, motivo: null } : { ok: false, motivo: r.motivo }
}

// A loja tem a senha de desconto cadastrada? (para a mensagem certa ao vendedor)
async function lojaTemSenhaDesconto(lojaId: string): Promise<boolean> {
  const supabase = await createServiceClient()
  const { data } = await supabase.from('lojas').select('senha_desconto').eq('id', lojaId).maybeSingle()
  return !!((data as { senha_desconto?: string | null } | null)?.senha_desconto ?? '').trim()
}

// ============================================================================
// DESCONTO 2ª PEÇA (garantia) — substitui o carimbo perdido na peça.
// Regras (dono, 23/11/2026): peça TOP 20 nunca entra; cliente que já usou → senha
// do gerente; acima de 40% → senha do gerente. A conferência roda no servidor,
// nunca só na tela.
// ============================================================================
const PCT_SEGUNDA_PECA_SEM_SENHA = 40

async function beneficioJaUsado(
  supabase: Awaited<ReturnType<typeof createServiceClient>>,
  pessoaId: string,
): Promise<{ criado_em: string } | null> {
  const { data } = await supabase
    .from('beneficios_segunda_peca')
    .select('created_at')
    .eq('pessoa_id', pessoaId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  return data ? { criado_em: (data as { created_at: string }).created_at } : null
}

export async function conferirBeneficioSegundaPeca(
  accessToken: string,
  pessoaId: string | null,
  produtoId: string,
  percentual: number,
  lojaId: string,
  senha: string | null,
): Promise<{ ok: boolean; top20?: boolean; jaUsou?: { criado_em: string } | null; precisaSenha?: boolean; erro?: string }> {
  const usuario = await requirePermissao('pdv', accessToken)
  const supabase = await createServiceClient()
  const { data: prod } = await supabase.from('produtos').select('nome, promocao_top20').eq('id', produtoId).maybeSingle()
  if (!prod) return { ok: false, erro: 'Produto não encontrado.' }
  if ((prod as { promocao_top20?: boolean | null }).promocao_top20) {
    return { ok: false, top20: true, erro: `"${(prod as { nome: string }).nome}" é peça TOP 20 — não entra em desconto.` }
  }
  if (!pessoaId) return { ok: false, erro: 'Selecione o cliente da venda para registrar o benefício da segunda peça.' }
  const usou = await beneficioJaUsado(supabase, pessoaId)
  const { isMaster } = await permissoesEfetivas(usuario.id)
  if (!isMaster && (usou != null || percentual > PCT_SEGUNDA_PECA_SEM_SENHA)) {
    const senhaOk = !!senha && (await validarSenhaDesconto(lojaId, senha))
    if (!senhaOk) {
      if (!(await lojaTemSenhaDesconto(lojaId))) {
        return { ok: false, jaUsou: usou, precisaSenha: true, erro: 'A loja não tem a senha do gerente cadastrada. Cadastre em Lojas → Editar → Senha de desconto.' }
      }
      return {
        ok: false, jaUsou: usou, precisaSenha: true,
        erro: usou
          ? 'Este cliente já usou o desconto de segunda peça. Precisa da senha do gerente.'
          : `Desconto acima de ${PCT_SEGUNDA_PECA_SEM_SENHA}% precisa da senha do gerente.`,
      }
    }
  }
  return { ok: true, jaUsou: usou }
}

export async function registrarBeneficioSegundaPeca(
  accessToken: string,
  input: { pessoa_id: string; produto_id: string; percentual: number; valor: number; loja_id: string; venda_id: string | null; senha: string | null },
): Promise<{ ok: boolean; erro?: string }> {
  const usuario = await requirePermissao('pdv', accessToken)
  const supabase = await createServiceClient()
  const { data: prod } = await supabase.from('produtos').select('nome, promocao_top20').eq('id', input.produto_id).maybeSingle()
  if (!prod) return { ok: false, erro: 'Produto não encontrado.' }
  if ((prod as { promocao_top20?: boolean | null }).promocao_top20) return { ok: false, erro: 'Peça TOP 20 não entra em desconto.' }
  const usou = await beneficioJaUsado(supabase, input.pessoa_id)
  const { isMaster } = await permissoesEfetivas(usuario.id)
  if (!isMaster && (usou != null || input.percentual > PCT_SEGUNDA_PECA_SEM_SENHA)) {
    if (!input.senha || !(await validarSenhaDesconto(input.loja_id, input.senha))) {
      if (!(await lojaTemSenhaDesconto(input.loja_id))) {
        return { ok: false, erro: 'A loja não tem a senha do gerente cadastrada. Cadastre em Lojas → Editar → Senha de desconto.' }
      }
      return { ok: false, erro: usou ? 'Cliente já usou o benefício — precisa da senha do gerente.' : 'Desconto acima de 40% precisa da senha do gerente.' }
    }
  }
  const { error } = await supabase.from('beneficios_segunda_peca').insert({
    pessoa_id: input.pessoa_id,
    produto_id: input.produto_id,
    venda_id: input.venda_id,
    loja_id: input.loja_id,
    percentual: Math.round(input.percentual * 100) / 100,
    valor: Math.round(input.valor * 100) / 100,
    criado_por: usuario.id,
  })
  if (error) return { ok: false, erro: 'Não foi possível registrar o benefício: ' + error.message }
  return { ok: true }
}

interface ItemCarrinho {
  produto_id: string | null
  nome: string
  quantidade: number
  preco_unitario: number
  desconto_item?: number
  promotion_id?: string
  promotion_discount_total?: number
}

async function produtoNoCusto(itens: { produto_id: string | null; preco_unitario: number }[]): Promise<string | null> {
  const supabase = await createServiceClient()
  const reais = itens.filter((i): i is { produto_id: string; preco_unitario: number } => i.produto_id != null)
  if (reais.length === 0) return null
  const { data, error } = await supabase.from('produtos').select('id, nome, preco_custo').in('id', reais.map((i) => i.produto_id))
  if (error) throw new Error('Não foi possível validar o preço de custo.')
  const produtos = new Map((data ?? []).map((p) => [p.id, p]))
  const item = reais.find((i) => {
    const produto = produtos.get(i.produto_id)
    return produto?.preco_custo != null && i.preco_unitario - Number((i as ItemCarrinho).desconto_item ?? 0) <= Number(produto.preco_custo)
  })
  return item ? produtos.get(item.produto_id)?.nome ?? null : null
}

async function tabelaSomenteConsulta(tabelaId: string | null): Promise<boolean> {
  if (!tabelaId) return false
  const supabase = await createServiceClient()
  const { data } = await supabase.from('tabelas_preco').select('usa_preco_custo').eq('id', tabelaId).maybeSingle()
  return !!data?.usa_preco_custo
}

export interface PagamentoInput {
  forma_pagamento_id: string
  valor: number
  taxa: number
  maquina: string
  parcelas: number
  status: 'pago' | 'pendente'
  combinado_entrega?: boolean
}

// Salva o carrinho atual como ORÇAMENTO (pré-venda) sem finalizar. Aparece no F3
// (buscarPedidosAbertos carrega status 'rascunho') e no módulo Pedidos p/ faturar depois.
export async function salvarOrcamentoPDV(
  accessToken: string,
  input: {
    itens: { produto_id: string | null; nome: string; quantidade: number; preco_unitario: number }[]
    pessoa_id: string | null
    desconto: number
    observacoes: string
    deposito_id: string | null
    tabela_preco_id: string | null
    forma_pagamento_id: string | null
  },
): Promise<{ id: string }> {
  const usuario = await requirePermissao('pdv', accessToken)
  if (await tabelaSomenteConsulta(input.tabela_preco_id)) throw new Error('Tabela CUSTO é somente consulta. Selecione uma tabela de venda.')
  const supabase = await createServiceClient()
  if (input.itens.length === 0) throw new Error('Carrinho vazio.')
  const { isMaster } = await permissoesEfetivas(usuario.id)
  // Linha a R$ 0,00 no orçamento não passa pela trava de custo: é rascunho (não move
  // estoque nem dinheiro) e quem valida brinde de verdade é o finalizarVenda.
  const itensReais = input.itens.filter((i) => i.produto_id && Number(i.preco_unitario) > 0.005)
  if (!isMaster && itensReais.length > 0) {
    const noCusto = await produtoNoCusto(itensReais.map((i) => ({ produto_id: i.produto_id!, preco_unitario: i.preco_unitario })))
    if (noCusto) throw new Error(`"${noCusto}" não pode ser vendido pelo preço de custo ou abaixo dele.`)
  }

  const { data: perfil } = await supabase.from('perfis').select('nome').eq('id', usuario.id).maybeSingle()
  const vendedorNome = (perfil as { nome?: string } | null)?.nome ?? usuario.email ?? ''

  const subtotal = input.itens.reduce((s, i) => s + i.quantidade * i.preco_unitario, 0)
  const total = Math.max(0, subtotal - (input.desconto || 0))

  const { data: pedido, error } = await supabase.from('pedidos').insert({
    tipo: 'orcamento',
    pessoa_id: input.pessoa_id,
    observacoes: input.observacoes || null,
    deposito_id: input.deposito_id,
    tabela_preco_id: input.tabela_preco_id,
    forma_pagamento_id: input.forma_pagamento_id,
    origem: 'pdv',
    vendedor_id: usuario.id,
    vendedor_nome: vendedorNome,
    desconto: input.desconto || 0,
    status: 'rascunho',
    total,
  }).select('id').single()
  if (error) throw new Error(error.message)

  const rows = input.itens.map((i) => ({
    pedido_id: pedido!.id,
    produto_id: i.produto_id || null,
    nome: i.produto_id ? null : i.nome,
    quantidade: i.quantidade,
    preco_unitario: i.preco_unitario,
    total_item: i.quantidade * i.preco_unitario,
  }))
  const { error: eItens } = await supabase.from('itens_pedido').insert(rows)
  if (eItens) throw new Error(eItens.message)

  return { id: pedido!.id }
}

// Caixa da loja está aberto? (pro PDV avisar/bloquear antes de vender). Por loja;
// fallback global se a migração caixa-por-loja ainda não rodou.
export async function caixaAbertoDaLoja(accessToken: string, lojaId: string): Promise<boolean> {
  await requirePermissao('pdv', accessToken)
  const supabase = await createServiceClient()
  let q = supabase.from('caixas').select('id').eq('status', 'aberto').limit(1)
  if (lojaId) q = q.eq('loja_id', lojaId)
  const { data, error } = await q.maybeSingle()
  if (error && error.message?.includes('loja_id')) {
    const { data: g } = await supabase.from('caixas').select('id').eq('status', 'aberto').limit(1).maybeSingle()
    return !!g
  }
  return !!data
}

// ===== BRINDES DE CAMPANHA =====
//
// Duas promoções não são desconto, são brinde: "comprou tela, ganhou película do
// mesmo modelo" e "passou do valor X, ganhou o brinde único". Nos dois casos a
// linha entra a R$ 0,00, o que cairia na trava de custo/piso — e o vendedor comum
// não conseguiria fechar a venda.
//
// A regra vive AQUI (servidor). O navegador só pede a lista e marca a linha; a
// autorização é sempre recalculada no F8, então ninguém "inventa" um brinde:
//   • película só é brinde se houver uma TELA no carrinho e o modelo bater;
//   • o brinde único só vale acima do valor mínimo e UMA vez (ver brindes_concedidos).
// Fora da janela de data das promoções nada disso existe — o R$ 0,00 volta a ser
// abaixo do custo, como sempre foi.
//
// `itens_venda.brinde` (migration 2026-11-27) guarda a linha pra conferência.

type PromoBrinde = { id: string; nome: string; tipo: string; valor: number }

async function promosBrinde(
  supabase: Awaited<ReturnType<typeof createServiceClient>>,
): Promise<{ pelicula: PromoBrinde | null; unico: PromoBrinde | null; unicoProdutoId: string | null }> {
  const hoje = hojeSP()
  const { data } = await supabase
    .from('promocoes')
    .select('id, nome, tipo, valor')
    .eq('ativa', true)
    .in('tipo', ['brinde_pelicula', 'brinde_total'])
    .or(`data_inicio.is.null,data_inicio.lte.${hoje}`)
    .or(`data_fim.is.null,data_fim.gte.${hoje}`)
  const lista = (data ?? []) as PromoBrinde[]
  const pelicula = lista.find((p) => p.tipo === 'brinde_pelicula') ?? null
  const unico = lista.find((p) => p.tipo === 'brinde_total') ?? null
  let unicoProdutoId: string | null = null
  if (unico) {
    // O produto do brinde único é o item cadastrado na promoção (nada fixo no código).
    const { data: item } = await supabase
      .from('itens_promocao').select('produto_id').eq('promocao_id', unico.id).limit(1).maybeSingle()
    unicoProdutoId = (item as { produto_id: string } | null)?.produto_id ?? null
  }
  return { pelicula, unico, unicoProdutoId }
}

/** Marca qual linha a R$ 0,00 é brinde legítimo. O resto segue a regra normal. */
async function classificarBrindes(itens: ItemCarrinho[], descontoVenda = 0): Promise<{
  pagos: ItemCarrinho[]
  brindes: { produto_id: string; nome: string }[]
  unicoPromoId: string | null
  unicoProdutoBrindeId: string | null
  erro: string | null
}> {
  const vazio = { pagos: itens, brindes: [], unicoPromoId: null, unicoProdutoBrindeId: null, erro: null }
  const TOLERANCIA = 0.005
  // ZERO é zero: preço negativo não é brinde, é caminho para "vender" com total zero.
  if (itens.some((i) => Number(i.preco_unitario) < -TOLERANCIA)) {
    return { ...vazio, erro: 'Preço negativo não é permitido na venda.' }
  }
  // Desconto por peça acima do preço deixaria o líquido negativo (o RPC também recusa;
  // aqui a mensagem sai clara e antes de qualquer conta de brinde).
  if (itens.some((i) => Number(i.desconto_item ?? 0) < 0 || Number(i.desconto_item ?? 0) > Number(i.preco_unitario) + TOLERANCIA)) {
    return { ...vazio, erro: 'Desconto do item maior que o preço da peça. Ajuste o desconto.' }
  }
  const ehZerado = (i: ItemCarrinho) => !!i.produto_id && Math.abs(Number(i.preco_unitario)) <= TOLERANCIA
  // Só linha de UMA unidade pode ser brinde. Quantidade maior segue a regra normal
  // (master libera, vendedor comum não) em vez de derrubar a venda inteira.
  const zerados = itens.filter((i) => ehZerado(i) && i.quantidade === 1)
  if (zerados.length === 0) return vazio

  const supabase = await createServiceClient()
  const promos = await promosBrinde(supabase)
  const ids = [...new Set(itens.map((i) => i.produto_id).filter((x): x is string => !!x))]
  const { data: prods } = await supabase.from('produtos').select('id, nome, categoria').in('id', ids)
  const porId = new Map((prods ?? []).map((p) => [p.id as string, p as { nome: string; categoria: string | null }]))

  // Valor que conta para o brinde único: só linha paga (brinde não soma, desconto abate).
  // desconto_item é POR UNIDADE — multiplica pela quantidade, senão a compra parece maior.
  const subtotalPago = itens
    .filter((i) => !ehZerado(i))
    .reduce((s, i) => s + i.quantidade * (i.preco_unitario - Number(i.desconto_item ?? 0)), 0) - Math.max(0, Number(descontoVenda) || 0)
  // Tela de verdade: tem preço. Linha de R$ 0,00 não dá direito a brinde (senão a
  // cortesia do master viraria uma fonte de película de graça). Conta UNIDADE, não
  // linha: dois aparelhos iguais na mesma linha dão direito a duas películas.
  const telas = itens.filter((i) => i.quantidade >= 1 && Number(i.preco_unitario) > TOLERANCIA
    && ehTela(porId.get(i.produto_id ?? '')?.categoria, porId.get(i.produto_id ?? '')?.nome))
  const unidadesTela = telas.reduce((s, t) => s + Math.max(1, t.quantidade), 0)

  const brindes: { produto_id: string; nome: string }[] = []
  // Guarda a LINHA concedida, não o produto: o mesmo produto pode ter outra linha que
  // NÃO é brinde (ex.: qtd 2 a R$ 0,00), e essa linha tem que continuar passando pela
  // trava de custo como qualquer outra.
  const linhasBrinde = new Set<ItemCarrinho>()
  let unicoPromoId: string | null = null
  let unicoProdutoBrindeId: string | null = null
  let peliculasDeBrinde = 0
  for (const item of zerados) {
    const p = porId.get(item.produto_id as string)
    if (!p) continue
    if (promos.pelicula && ehCategoriaPelicula(p.categoria)) {
      const casa = telas.some((t) => peliculaServeParaTela(porId.get(t.produto_id ?? '')?.nome ?? '', p.nome))
      if (!casa) continue
      // UMA película por tela. Sem este teto, uma tela liberava o catálogo todo de graça.
      if (peliculasDeBrinde >= unidadesTela) {
        return { ...vazio, erro: 'A venda tem mais películas de brinde do que telas. Cada tela dá direito a UMA película.' }
      }
      peliculasDeBrinde++
      brindes.push({ produto_id: item.produto_id as string, nome: item.nome })
      linhasBrinde.add(item)
      continue
    }
    // Brinde único: um só, do produto cadastrado na promoção e acima do mínimo.
    if (promos.unico && promos.unicoProdutoId && !unicoPromoId
      && item.produto_id === promos.unicoProdutoId
      && subtotalPago >= Number(promos.unico.valor ?? 0)) {
      brindes.push({ produto_id: item.produto_id as string, nome: item.nome })
      linhasBrinde.add(item)
      unicoPromoId = promos.unico.id
      unicoProdutoBrindeId = item.produto_id as string
    }
  }

  const pagos = itens.filter((i) => !linhasBrinde.has(i))
  return { pagos, brindes, unicoPromoId, unicoProdutoBrindeId, erro: null }
}

// Opções de brinde para o carrinho atual (o vendedor escolhe; a venda revalida).
export async function brindesDoCarrinho(
  accessToken: string,
  telas: { id: string; nome: string }[],
  depositoId: string,
): Promise<BrindesDoCarrinho> {
  await requirePermissao('pdv', accessToken)
  const supabase = await createServiceClient()
  const promos = await promosBrinde(supabase)
  const resultado: BrindesDoCarrinho = { peliculas: [], unico: null }
  if (!promos.pelicula && !promos.unico) return resultado

  // Estoque no depósito da venda (brinde baixa estoque como venda normal).
  const estoqueDe = (linhas: { deposito_id: string; quantidade: number }[] | null | undefined) =>
    (linhas ?? []).find((e) => e.deposito_id === depositoId)?.quantidade ?? 0

  if (promos.pelicula) {
    // Só os números do modelo servem de filtro no banco (marca sozinha traz o catálogo
    // todo). Tela que lista vários modelos ("A15/M15") precisa de OU, não E: a película
    // do A15 não tem o M15 no nome.
    for (const tela of telas.slice(0, 4)) {
      const numeros = palavrasModelo(tela.nome).filter((w) => /\d/.test(w)).slice(0, 3)
      let q = supabase.from('produtos')
        .select('id, nome, codigo, estoque(deposito_id, quantidade)')
        .eq('ativo', true).ilike('categoria', '%PELICULA%')
        // Película TRASEIRA cobre a traseira do aparelho, não a tela: não é brinde de tela.
        .not('nome', 'ilike', '%TRASEIRA%')
      if (numeros.length > 0) q = q.or(numeros.map((n) => `nome.ilike.%${n}%`).join(','))
      const { data } = await q.limit(120)
      const todas = ((data ?? []) as { id: string; nome: string; codigo: string | null; estoque: { deposito_id: string; quantidade: number }[] | null }[])
        .filter((p) => peliculaServeParaTela(tela.nome, p.nome))
        .sort((a, b) => pontuacaoModelo(tela.nome, b.nome) - pontuacaoModelo(tela.nome, a.nome))
        .map((p) => ({ id: p.id, nome: p.nome, codigo: p.codigo, estoque: estoqueDe(p.estoque) }))
      // Sem estoque no depósito da venda não dá para conceder. Mas avisar é diferente
      // de esconder: película existe e acabou → o vendedor precisa saber que NÃO tem
      // brinde, senão ele tenta dar desconto na mão e cai na trava de custo.
      const comEstoque = todas.filter((p) => p.estoque > 0).slice(0, 6)
      if (comEstoque.length > 0) {
        resultado.peliculas.push({ tela_id: tela.id, tela_nome: tela.nome, opcoes: comEstoque })
      } else if (todas.length > 0) {
        resultado.peliculas.push({ tela_id: tela.id, tela_nome: tela.nome, opcoes: [], semEstoque: true })
      }
    }
  }

  if (promos.unico && promos.unicoProdutoId) {
    const { data: prod } = await supabase
      .from('produtos').select('id, nome, codigo, estoque(deposito_id, quantidade)')
      .eq('id', promos.unicoProdutoId).maybeSingle()
    if (prod) {
      const p = prod as { id: string; nome: string; codigo: string | null; estoque: { deposito_id: string; quantidade: number }[] | null }
      // Já concedido nesta campanha? (tabela pode não existir antes da migration)
      const { data: claim, error: eClaim } = await supabase
        .from('brindes_concedidos').select('promocao_id').eq('promocao_id', promos.unico.id)
      const disponivel = !!eClaim || (claim ?? []).length === 0
      resultado.unico = {
        produto: { id: p.id, nome: p.nome, codigo: p.codigo, estoque: estoqueDe(p.estoque) },
        minimo: Number(promos.unico.valor ?? 0),
        disponivel,
      }
    }
  }
  return resultado
}

export async function finalizarVenda(
  accessToken: string,
  itens: ItemCarrinho[],
  pagamentos: PagamentoInput[],
  pessoa_id: string | null,
  desconto: number,
  observacoes: string,
  deposito_id: string = '',
  series: { produto_id: string; serie: string }[] = [],
  credito_valor: number = 0,
  desconto_manual: number = 0,
  tipo_entrega: 'retirada' | 'entrega' = 'retirada',
  endereco_entrega: string | null = null,
  tabela_preco_id: string | null = null,
  rota_entrega: string | null = null,
  horario_entrega: string | null = null,
  pedidoApp: { pedidoId: string; unidade: string } | null = null,
  /** senha de liberação da loja, só quando o cliente está bloqueado (`bloqueado_venda`) */
  liberacaoSenha: string | null = null,
): Promise<
  | { erro: string }
  | { vendaId: string; vendaNumero: number | null; total: number; estoqueAtualizado: Record<string, number>; vendedorNome: string; jaExistia?: boolean }
> {
  if (itens.length === 0) return { erro: 'Carrinho vazio' }
  if (!deposito_id) return { erro: 'Depósito não selecionado' }
  if (pagamentos.length === 0 && credito_valor <= 0) return { erro: 'Selecione a forma de pagamento' }
  // IMEI/SÉRIE DESLIGADO (decisão do dono, 04/11/2026): a venda não amarra mais
  // número de série. Ignora o que vier do cliente — o RPC aceita lista vazia e
  // simplesmente não mexe em numeros_serie. Dado antigo fica intacto.
  series = []

  let usuario: { id: string; email: string | null }
  try {
    usuario = await requirePermissao('pdv', accessToken)
  } catch (e) {
    return { erro: 'Sessão expirada. Recarregue a página (F5) e entre novamente. ' + (e instanceof Error ? e.message : '') }
  }

  // CLIENTE BLOQUEADO — trava de verdade, diferente do aviso `nao_vender`.
  // Roda ANTES de qualquer gravação e antes do caminho de pedido do app, para não
  // existir venda de cliente bloqueado por nenhuma porta. Quem libera é a SENHA DE
  // LIBERAÇÃO (a mesma das devoluções, guardada como hash e trocada em Configurações),
  // conferida aqui no servidor; a liberação fica registrada em `bloqueios_liberados`.
  let liberacaoBloqueio: { lojaId: string | null; motivo: string | null } | null = null
  if (pessoa_id) {
    const svcBloqueio = await createServiceClient()
    const { data: pes, error: erroPes } = await svcBloqueio.from('pessoas')
      .select('id, bloqueado_venda, nao_vender_motivo').eq('id', pessoa_id).maybeSingle()
    // Coluna ainda não existe (migration não colada): vende como antes, sem travar o
    // balcão. Travar TODA venda por causa de SQL pendente seria pior do que o bloqueio
    // não valer — e o erro fica no log para alguém colar o SQL.
    if (erroPes?.message?.includes('bloqueado_venda')) {
      console.error('finalizarVenda: coluna pessoas.bloqueado_venda ausente — aplique a migration 2026-12-04-cliente-bloqueado-venda.sql')
    } else if (erroPes) {
      return { erro: 'Não foi possível conferir o cadastro do cliente: ' + erroPes.message }
    } else if ((pes as { bloqueado_venda?: boolean | null } | null)?.bloqueado_venda === true) {
      const motivo = (pes as { nao_vender_motivo?: string | null } | null)?.nao_vender_motivo ?? null
      const conferida = liberacaoSenha ? await verificarSenhaLiberacao(liberacaoSenha) : { ok: false as const, motivo: 'errada' as const }
      const impedimento = erroClienteBloqueado({ bloqueado: true, motivo }, conferida.ok)
      if (impedimento) {
        if (!conferida.ok && conferida.motivo === 'nao_configurada') {
          return { erro: impedimento + ' Nenhuma senha de liberação cadastrada — cadastre em Configurações.' }
        }
        if (liberacaoSenha && !conferida.ok) return { erro: impedimento + ' Senha de liberação incorreta.' }
        return { erro: impedimento }
      }
      // a loja entra só no registro de auditoria (não decide mais nada)
      const { data: dep } = await svcBloqueio.from('depositos').select('loja_id').eq('id', deposito_id).maybeSingle()
      liberacaoBloqueio = { lojaId: (dep as { loja_id?: string | null } | null)?.loja_id ?? null, motivo }
    }
  }

  if (pedidoApp) {
    try {
      const pedido = await carregarPedidoAppPDV(pedidoApp.pedidoId, pedidoApp.unidade, accessToken)
      if (!pedido.vendaId && (pessoa_id !== pedido.pessoaId || desconto !== 0 || desconto_manual !== 0 || credito_valor !== 0
        || !pedido.depositos.some(d => d.id === deposito_id) || itens.length !== pedido.itens.length
        || new Set(itens.map(i => i.produto_id)).size !== itens.length
        || itens.some(i => !pedido.itens.some(p => p.id === i.produto_id && p.quantidade === i.quantidade
          && p.preco === i.preco_unitario && Number(i.desconto_item ?? 0) === 0)))) {
        return { erro: 'O pedido vinculado deve manter cliente, peças, quantidades e preços originais.' }
      }
      // Nunca criar uma venda genérica para depois tentar vinculá-la.
      const resultado = await finalizarPedidoAppPDV(pedidoApp.pedidoId, pedidoApp.unidade, deposito_id, pagamentos, series, accessToken)
      if ('erro' in resultado) return { erro: resultado.erro }
      const svc = await createServiceClient()
      const [{ data: venda, error: erroVenda }, { data: estoque, error: erroEstoque }] = await Promise.all([
        svc.from('vendas').select('numero,total,vendedor_nome,status').eq('id', resultado.vendaId).maybeSingle(),
        svc.from('estoque').select('produto_id,quantidade').eq('deposito_id', deposito_id).in('produto_id', pedido.itens.map(i => i.id)),
      ])
      if (erroVenda || !venda || erroEstoque) return { erro: 'Venda registrada; consulte o pedido antes de repetir. Não foi possível carregar o comprovante.' }
      if (venda.status !== 'concluida') return { erro: 'Esta venda já foi cancelada. Consulte o histórico do pedido.' }
      if (!resultado.jaExistia) for (const i of pedido.itens) void sincronizarEstoqueML(i.id)
      // pedido do app com cliente bloqueado liberado pela senha: registra a liberação
      // também neste caminho (o insert de baixo só roda no fluxo comum do balcão).
      if (liberacaoBloqueio && !resultado.jaExistia) {
        const { error: eLib } = await svc.from('bloqueios_liberados').insert({
          pessoa_id, loja_id: liberacaoBloqueio.lojaId, venda_id: resultado.vendaId,
          usuario_id: usuario.id, usuario_email: usuario.email, motivo: liberacaoBloqueio.motivo,
        })
        if (eLib) console.error('finalizarVenda: falha ao registrar liberação (pedido do app):', eLib.message)
      }
      return { vendaId: resultado.vendaId, vendaNumero: venda.numero ?? resultado.vendaNumero,
        total: Number(venda.total), vendedorNome: venda.vendedor_nome ?? '', jaExistia: resultado.jaExistia,
        estoqueAtualizado: Object.fromEntries((estoque ?? []).map(e => [e.produto_id, Number(e.quantidade)])) }
    } catch {
      return { erro: 'Não foi possível conferir a conclusão. Atualize o pedido antes de tentar novamente.' }
    }
  }

  if (await tabelaSomenteConsulta(tabela_preco_id)) return { erro: 'Tabela CUSTO é somente consulta. Selecione uma tabela de venda.' }

  // Brindes da campanha: separa a linha de R$ 0,00 que a regra autorizou. Ela não
  // passa pela trava de custo nem pelo piso de preço — mas as DUAS continuam valendo
  // para todo o resto, e um R$ 0,00 sem regra que bata é recusado como sempre foi.
  let brinde: Awaited<ReturnType<typeof classificarBrindes>>
  try {
    brinde = await classificarBrindes(itens, desconto)
  } catch (e) {
    return { erro: 'Não foi possível validar os brindes da campanha: ' + (e instanceof Error ? e.message : String(e)) }
  }
  if (brinde.erro) return { erro: brinde.erro }
  const itensPagos = brinde.pagos

  // Abaixo do custo: bloqueia pra todo mundo, MENOS o Master (dono).
  try {
    const { isMaster } = await permissoesEfetivas(usuario.id)
    if (!isMaster) {
      const noCusto = await produtoNoCusto(itensPagos)
      if (noCusto) return { erro: `"${noCusto}" não pode ser vendido pelo preço de custo ou abaixo dele.` }
    }
  } catch (e) {
    return { erro: e instanceof Error ? e.message : 'Não foi possível validar o preço de custo.' }
  }

  // Limite de operação: só quem tem 'venda_desconto' pode dar desconto MANUAL.
  // (desconto de promoção é automático e não conta.)
  if (desconto_manual > 0) {
    const { permissoes, isMaster } = await permissoesEfetivas(usuario.id)
    if (!temPermissao(permissoes, 'venda_desconto', isMaster)) {
      return { erro: 'Seu cargo não permite dar desconto. Chame o gerente.' }
    }
  }

  // Piso de venda: item abaixo do preco_minimo exige 'venda_abaixo_minimo'.
  // (brinde autorizado pela campanha não entra nesta conta)
  try {
    const svc = await createServiceClient()
    const idsReais = itensPagos.filter((i) => i.produto_id).map((i) => i.produto_id as string)
    const { data: pisos } = idsReais.length > 0
      ? await svc.from('produtos').select('id, nome, preco_minimo').in('id', idsReais).gt('preco_minimo', 0)
      : { data: null }
    const abaixo = ((pisos ?? []) as { id: string; nome: string; preco_minimo: number }[])
      .map((p) => ({ ...p, item: itensPagos.find((i) => i.produto_id === p.id) }))
      .filter((p): p is { id: string; nome: string; preco_minimo: number; item: ItemCarrinho } => !!p.item && p.item.preco_unitario - Number(p.item.desconto_item ?? 0) < Number(p.preco_minimo))
    if (abaixo.length > 0) {
      const { permissoes, isMaster } = await permissoesEfetivas(usuario.id)
      if (!temPermissao(permissoes, 'venda_abaixo_minimo', isMaster)) {
        const p = abaixo[0]
        return { erro: `"${p.nome}" está abaixo do preço mínimo (R$ ${Number(p.preco_minimo).toFixed(2)}). Seu cargo não permite vender abaixo do piso.` }
      }
    }
  } catch { /* coluna preco_minimo ainda não existe — sem piso */ }

  let supabase: Awaited<ReturnType<typeof createServiceClient>>
  try {
    supabase = await createServiceClient()
  } catch (e) {
    return { erro: 'Erro ao conectar ao banco: ' + String(e) }
  }

  // TRAVA DO DEPÓSITO (29/11/2026): venda de balcão sai do depósito da LOJA.
  // Em novembro/2026, em Teresópolis, 22 vendas (24 peças) saíram direto do depósito
  // ESTOQUE — o de guarda — porque o PDV deixa trocar o depósito no cabeçalho. A peça
  // vendida essa vez saía sem remessa: o guarda baixava sem documento e o balcão ficava
  // com saldo que não existe. Quem não é master vende pelo depósito padrão da loja.
  {
    const { data: depoVenda } = await supabase
      .from('depositos').select('nome, loja_id').eq('id', deposito_id).maybeSingle()
    const lojaDaVenda = (depoVenda as { nome?: string | null; loja_id?: string | null } | null)?.loja_id ?? null
    const { data: lojaVenda } = lojaDaVenda
      ? await supabase.from('lojas').select('deposito_padrao_id').eq('id', lojaDaVenda).maybeSingle()
      : { data: null }
    const padraoId = (lojaVenda as { deposito_padrao_id?: string | null } | null)?.deposito_padrao_id ?? null
    const { data: depoPadrao } = padraoId
      ? await supabase.from('depositos').select('nome').eq('id', padraoId).maybeSingle()
      : { data: null }
    const { isMaster } = await permissoesEfetivas(usuario.id).catch(() => ({ isMaster: false }))
    // Loja ATIVA da sessão (cookie do seletor do topo) — é ela que manda na venda. Lida
    // pelo cookie direto porque em server action o cookie pode vir vazio: sem cookie não
    // dá para provar a loja, então a trava não se aplica (quem protege é a tela, que
    // monta o PDV só com a loja ativa).
    let lojaAtivaId: string | null = null
    let nomeLojaAtiva: string | null = null
    try {
      const ck = await lojaAtivaDoCookie()
      if (ck && ck !== lojaDaVenda) {
        lojaAtivaId = ck
        const { data: lj } = await supabase.from('lojas').select('nome').eq('id', ck).maybeSingle()
        nomeLojaAtiva = (lj as { nome?: string | null } | null)?.nome ?? null
      }
    } catch { /* sem cookie/sem headers — segue sem trava de loja */ }
    const erroDeposito = erroDepositoDaVenda({
      depositoId: deposito_id,
      depositoPadraoLoja: padraoId,
      nomeDeposito: (depoVenda as { nome?: string | null } | null)?.nome ?? null,
      nomeDepositoPadrao: (depoPadrao as { nome?: string | null } | null)?.nome ?? null,
      isMaster,
      depositoLojaId: lojaDaVenda,
      lojaAtivaId,
      nomeLojaAtiva,
    })
    if (erroDeposito) return { erro: erroDeposito }
  }

  // TRAVA (equipe): o caixa DESTA LOJA precisa estar aberto pra vender. Escopo por
  // loja (do depósito da venda); se a migração caixa-por-loja ainda não rodou,
  // cai numa checagem global (qualquer caixa aberto).
  let caixaId: string | null = null
  try {
    const { data: depo } = await supabase.from('depositos').select('loja_id').eq('id', deposito_id).maybeSingle()
    const lojaVenda = (depo as { loja_id?: string | null } | null)?.loja_id ?? null
    let q = supabase.from('caixas').select('id').eq('status', 'aberto').limit(1)
    if (lojaVenda) q = q.eq('loja_id', lojaVenda)
    const { data: cx, error: cxErr } = await q.maybeSingle()
    if (cxErr && cxErr.message?.includes('loja_id')) {
      const { data: cxG } = await supabase.from('caixas').select('id').eq('status', 'aberto').limit(1).maybeSingle()
      caixaId = cxG?.id ?? null
    } else {
      caixaId = cx?.id ?? null
    }
  } catch { caixaId = null }
  if (!caixaId) return { erro: 'O caixa desta loja está fechado. Abra o caixa em "Operação do PDV" antes de registrar vendas.' }

  // Busca nome do vendedor no perfil
  const { data: perfil } = await supabase
    .from('perfis')
    .select('nome')
    .eq('id', usuario.id)
    .maybeSingle()
  const vendedorNome = perfil?.nome ?? usuario.email ?? ''

  // Brinde único: reserva ANTES de gravar a venda. A chave primária de
  // brindes_concedidos é a promoção, então o INSERT é atômico — dois caixas ao mesmo
  // tempo, um concede e o outro é recusado. Se a venda falhar, a reserva é devolvida.
  let reservaBrinde = false
  if (brinde.unicoPromoId) {
    // Reserva sem venda (processo morreu entre a reserva e o commit, timeout da função)
    // não pode travar a campanha para sempre: passadas 6 horas, ela é descartada.
    // A janela é folgada de propósito — varrer uma venda EM ANDAMENTO reabriria o
    // cadeado para outro caixa enquanto a primeira ainda está fechando.
    const corte = new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString()
    await supabase.from('brindes_concedidos')
      .delete().eq('promocao_id', brinde.unicoPromoId).is('venda_id', null).lt('criado_em', corte)

    const { data: claim, error: eClaim } = await supabase
      .from('brindes_concedidos')
      .upsert(
        { promocao_id: brinde.unicoPromoId, brinde_produto_id: brinde.unicoProdutoBrindeId },
        { onConflict: 'promocao_id', ignoreDuplicates: true },
      )
      .select('promocao_id')
    if (eClaim) {
      // Sem a tabela (migration não aplicada) não há cadeado: melhor recusar do que
      // entregar o brinde único sem trava nenhuma.
      return { erro: 'Não foi possível reservar o brinde único da campanha. Aplique a migration 2026-11-27-black-brinde.sql. Remova o brinde para finalizar a venda.' }
    }
    if ((claim ?? []).length === 0) {
      return { erro: 'O brinde desta campanha já foi concedido. Remova o brinde para finalizar a venda.' }
    }
    reservaBrinde = true
  }

  /** Devolve a reserva do brinde quando a venda não sai. */
  const liberarBrinde = async () => {
    if (!reservaBrinde || !brinde.unicoPromoId) return
    // `venda_id is null`: se o RPC já gravou a venda e o retorno se perdeu, a reserva
    // está amarrada a uma venda real e NÃO pode ser devolvida.
    const { error: eDel } = await supabase.from('brindes_concedidos')
      .delete().eq('promocao_id', brinde.unicoPromoId).is('venda_id', null)
    if (eDel) console.error('finalizarVenda: falha ao devolver reserva do brinde:', eDel.message)
    reservaBrinde = false
  }

  let { data, error } = await supabase.rpc('finalizar_venda_com_desconto_item', {
    p_itens: itens,
    p_pagamentos: pagamentos,
    p_pessoa_id: pessoa_id,
    p_desconto: desconto,
    p_observacoes: observacoes || null,
    p_deposito_id: deposito_id,
    p_series: series,
    p_vendedor_id: usuario.id,
    p_vendedor_nome: vendedorNome,
    p_credito_valor: credito_valor,
    p_tipo_entrega: tipo_entrega,
    p_endereco_entrega: endereco_entrega,
  })

  // A migration que adiciona tipo_entrega/endereco_entrega ao RPC (2026-08-28)
  // pode ainda não ter sido colada no Supabase quando isto for pro ar — sem essa
  // rede de segurança, TODA venda pararia de funcionar até alguém colar o SQL.
  // Cai pra assinatura antiga (sem entrega) só nesse caso específico.
  if (error?.code === 'PGRST202') {
    if (itens.some((i) => Number(i.desconto_item ?? 0) > 0)) {
      await liberarBrinde()
      return { erro: 'Atualização de desconto por peça ainda não foi aplicada no banco.' }
    }
    ({ data, error } = await supabase.rpc('finalizar_venda', {
      p_itens: itens,
      p_pagamentos: pagamentos,
      p_pessoa_id: pessoa_id,
      p_desconto: desconto,
      p_observacoes: observacoes || null,
      p_deposito_id: deposito_id,
      p_series: series,
      p_vendedor_id: usuario.id,
      p_vendedor_nome: vendedorNome,
      p_credito_valor: credito_valor,
    }))
  }

  if (error) {
    await liberarBrinde()
    return { erro: error.message }
  }
  if (!data) {
    await liberarBrinde()
    return { erro: 'RPC retornou vazio. Verifique o banco.' }
  }

  // Cliente bloqueado liberado pela senha: registra quem liberou e em qual venda.
  // Falhar aqui não derruba a venda (o dinheiro já entrou) — mas fica no console.
  if (liberacaoBloqueio) {
    const { error: eLib } = await supabase.from('bloqueios_liberados').insert({
      pessoa_id,
      loja_id: liberacaoBloqueio.lojaId,
      venda_id: data.venda_id as string,
      usuario_id: usuario.id,
      usuario_email: usuario.email,
      motivo: liberacaoBloqueio.motivo,
    })
    if (eLib) console.error('finalizarVenda: falha ao registrar liberação de cliente bloqueado:', eLib.message)
  }

  // Brinde gravado na venda: marca a linha (relatório/conferência) e amarra a reserva.
  // `preco_unitario = 0` separa a linha de brinde de uma linha PAGA do mesmo produto.
  if (brinde.brindes.length > 0) {
    const { error: eBrinde } = await supabase.from('itens_venda')
      .update({ brinde: true })
      .eq('venda_id', data.venda_id as string)
      .eq('preco_unitario', 0)
      .in('produto_id', brinde.brindes.map((b) => b.produto_id))
    if (eBrinde) console.error('finalizarVenda: falha ao marcar brinde na venda:', eBrinde.message)
  }
  if (reservaBrinde && brinde.unicoPromoId) {
    // Amarrar a venda à reserva é o que impede a limpeza de 6h de apagar o cadeado
    // de uma venda que já saiu. Duas tentativas: falhar aqui só custa rastro.
    let eVenda = (await supabase.from('brindes_concedidos')
      .update({ venda_id: data.venda_id as string })
      .eq('promocao_id', brinde.unicoPromoId)).error
    if (eVenda) {
      eVenda = (await supabase.from('brindes_concedidos')
        .update({ venda_id: data.venda_id as string })
        .eq('promocao_id', brinde.unicoPromoId)).error
    }
    if (eVenda) console.error('finalizarVenda: falha ao amarrar brinde à venda:', eVenda.message)
  }

  // "Combinou pagar na entrega": marca o fiado da venda (categoria) pra aparecer
  // destacado na lista de cobrança. Fazemos aqui (pós-RPC) pra não mexer no
  // finalizar_venda, que já é o RPC mais crítico do sistema.
  if (pagamentos.some((p) => p.combinado_entrega)) {
    const { error: eComb } = await supabase
      .from('lancamentos')
      .update({ categoria: 'Combinado na entrega' })
      .eq('venda_id', data.venda_id as string)
      .eq('tipo', 'receber').eq('status', 'pendente')
    if (eComb) console.error('finalizarVenda: falha ao marcar combinado entrega:', eComb.message)
  }

  // Rota + horário da entrega (centro/bairro/itaipava) — gravado pós-RPC pra não
  // mexer no finalizar_venda (RPC crítico). Colunas adicionadas em 2026-09-23.
  if (rota_entrega || horario_entrega) {
    const { error: eRota } = await supabase.from('vendas').update({ rota_entrega, horario_entrega }).eq('id', data.venda_id as string)
    if (eRota) console.error('finalizarVenda: falha ao gravar rota de entrega:', eRota.message)
  }

  // Amarra a venda ao caixa aberto (pro fechamento X/Z reconciliar por caixa).
  // supabase-js NUNCA lança (retorna {error}), então um try/catch aqui nunca
  // pegava nada de verdade — uma falha real neste update ficava
  // completamente invisível, e a venda sumia do fechamento sem nenhum rastro.
  const { error: eCaixaVenda } = await supabase.from('vendas').update({ caixa_id: caixaId }).eq('id', data.venda_id as string)
  if (eCaixaVenda) console.error('finalizarVenda: falha ao amarrar venda ao caixa:', eCaixaVenda.message, 'venda_id:', data.venda_id)

  // Estoque mudou pra cada item vendido — avisa o Mercado Livre se algum
  // deles tiver anúncio linkado (fire-and-forget, nunca falha a venda).
  for (const item of itens) {
    if (item.produto_id) void sincronizarEstoqueML(item.produto_id)
  }

  // A venda pode ser a entrega de uma ENCOMENDA que já chegou: sai do aviso do vendedor.
  // Encomenda entregue sem isso ficava "chegou" para sempre e o aviso nunca fechava.
  try {
    await marcarEntreguePelaVenda(supabase, {
      pessoa_id,
      produto_ids: itens.map((i) => i.produto_id).filter(Boolean) as string[],
    })
  } catch (e) {
    console.error('finalizarVenda: falha ao marcar encomenda entregue:', e instanceof Error ? e.message : e)
  }

  // Vendedor (rastreabilidade), fiado vinculado e baixa de IMEI já nascem
  // dentro do RPC finalizar_venda — sem escrita posterior nem race.

  await logAtividade('venda.finalizar', {
    venda_id: data.venda_id,
    venda_numero: data.venda_numero ?? null,
    total: data.total,
    vendedor: vendedorNome,
  }, usuario, '/painel/pdv')

  return {
    vendaId: data.venda_id as string,
    vendaNumero: data.venda_numero as number | null,
    total: data.total as number,
    estoqueAtualizado: data.estoque_atualizado as Record<string, number>,
    vendedorNome,
  }
}

export interface PagamentoHistorico {
  valor: number
  forma: string
  data: string
  tipo?: 'desconto'   // sem tipo = dinheiro que entrou de verdade
}

export interface CrediarioItem {
  id: string
  descricao: string
  valor: number
  valor_pago: number
  pessoa_nome: string | null
  data_vencimento: string | null
  created_at: string
  codigo: number | null
  venda_id: string | null
  loja_id: string | null
  venda_numero: number | null
  pessoa_id: string | null
  historico_pagamentos: PagamentoHistorico[] | null
}

export interface DetalheVenda {
  id: string
  numero: number | null
  total: number
  desconto: number
  created_at: string
  vendedor_nome: string | null
  deposito_nome: string | null
  observacoes: string | null
  forma_pagamento_nome: string | null
  itens: { nome: string; quantidade: number; preco_unitario: number; total_item: number }[]
}

// Traz os fiados E o limite/rotina de cada pessoa NUMA ÚNICA action.
//
// Antes eram 2 actions (fiados, depois as pessoas). O Next SERIALIZA server actions —
// uma espera a outra —, então abrir o F9 custava as duas somadas. Os nomes saem dos
// próprios fiados aqui no servidor: não precisa de segunda viagem pra descobri-los.
export async function buscarCrediario(
  accessToken: string,
  lojaId: string,
): Promise<{ itens: CrediarioItem[]; infoPessoas: Record<string, { limite: number; rotina: string | null }> }> {
  await requirePermissao('pdv', accessToken)
  const supabase = await createServiceClient()
  // PAGINADO. Esta consulta não tinha `fetchAll` e o PostgREST corta em 1.000
  // linhas: passando disso, o crediário do PDV mostrava MENOS dívidas que a tela
  // Fiados (que pagina) — fiado pendente sumia da cobrança dentro da loja.
  // A query é construída DENTRO do callback porque `.range()` muta o builder.
  // `venda_numero` não vem daqui (não há FK lancamentos→vendas): é preenchido
  // logo abaixo pelo lote de vendas, por isso o tipo de leitura não o exige.
  const todos = (await fetchAll<Omit<CrediarioItem, 'venda_numero'>>((from, to) => supabase
    .from('lancamentos')
    .select('id, descricao, valor, valor_pago, pessoa_nome, pessoa_id, data_vencimento, created_at, codigo, venda_id, loja_id, historico_pagamentos')
    .eq('tipo', 'receber')
    .eq('status', 'pendente')
    .order('data_vencimento', { ascending: true })
    .order('id')
    .range(from, to))) as CrediarioItem[]

  // Número amigável da venda (#500) — coluna `vendas.numero`. Sem isso o código do
  // crediário cai no fatiado do UUID (#FF275D) e não bate com o número dos Pedidos.
  // NÃO há FK lancamentos→vendas (embed falha), então busca em lote; fatiar o .in()
  // por 200 evita estourar a URL do PostgREST. Ver [[bug-in-muitos-ids-url-limit]].
  // pessoa_id vem da VENDA (FK de verdade), nunca por nome — nome duplicado
  // já é problema conhecido no cadastro, usar por texto pra debitar crédito
  // arriscava descontar saldo do cliente errado.
  const numeroPorVenda: Record<string, number> = {}
  const pessoaPorVenda: Record<string, string | null> = {}
  const caixaPorVenda: Record<string, string | null> = {}
  const vendaIds = [...new Set(todos.map((i) => i.venda_id).filter(Boolean))] as string[]
  if (vendaIds.length) {
    try {
      for (let i = 0; i < vendaIds.length; i += 200) {
        const { data: vs } = await supabase
          .from('vendas')
          .select('id, numero, pessoa_id, caixa_id')
          .in('id', vendaIds.slice(i, i + 200))
        for (const v of vs ?? []) {
          if (v.numero != null) numeroPorVenda[v.id as string] = v.numero as number
          pessoaPorVenda[v.id as string] = (v.pessoa_id as string | null) ?? null
          caixaPorVenda[v.id as string] = (v.caixa_id as string | null) ?? null
        }
      }
    } catch { /* sem número/pessoa — o código cai no fallback (descrição/UUID), vale-crédito só não aparece */ }
  }

  // Loja de cada fiado: `lancamentos.loja_id` primeiro; senão venda→caixa→loja
  // (fiados antigos nasceram sem loja_id — o caixa resolve). F9 mostra SÓ a loja
  // do caixa atual, igual à regra do vale (fiado de outra loja não aparece).
  const lojaPorVenda: Record<string, string | null> = {}
  const caixaIds = [...new Set(Object.values(caixaPorVenda).filter(Boolean))] as string[]
  if (caixaIds.length) {
    try {
      const { data: cx } = await supabase.from('caixas').select('id, loja_id').in('id', caixaIds)
      const lojaDoCaixa: Record<string, string | null> = {}
      for (const c of cx ?? []) lojaDoCaixa[c.id as string] = (c.loja_id as string | null) ?? null
      for (const [vid, cid] of Object.entries(caixaPorVenda)) {
        lojaPorVenda[vid] = cid ? (lojaDoCaixa[cid] ?? null) : null
      }
    } catch { /* sem caixa/loja — o fiado fica de fora se a loja não for a do caixa */ }
  }

  const itens = todos.filter((it) => {
    const lj = it.loja_id || (it.venda_id ? (lojaPorVenda[it.venda_id] ?? null) : null)
    return lj === lojaId
  })

  for (const it of itens) {
    it.venda_numero = (it.venda_id && numeroPorVenda[it.venda_id]) || null
    // Precedência IGUAL à RPC receber_fiados_vale: pessoa_id do lançamento primeiro,
    // senão da venda. Antes só olhava a venda — fiado avulso/importado com pessoa_id
    // direto no lançamento ficava sem vale na tela (e divergiria do que a RPC valida).
    it.pessoa_id = (it.pessoa_id ?? null) || ((it.venda_id && pessoaPorVenda[it.venda_id]) || null)
  }

  // limite/rotina das pessoas dos fiados — nunca derruba a lista se falhar
  const infoPessoas: Record<string, { limite: number; rotina: string | null }> = {}
  const nomes = [...new Set(itens.map((i) => i.pessoa_nome).filter(Boolean))] as string[]
  if (nomes.length) {
    try {
      for (let i = 0; i < nomes.length; i += 200) {
        const { data: ps } = await supabase
          .from('pessoas')
          .select('nome, limite_credito, rotina_pagamento')
          .in('nome', nomes.slice(i, i + 200))
        for (const p of ps ?? []) {
          infoPessoas[p.nome] = { limite: Number(p.limite_credito) || 0, rotina: (p.rotina_pagamento as string | null) ?? null }
        }
      }
    } catch { /* sem limite/rotina — a lista de fiados vale por si */ }
  }
  return { itens, infoPessoas }
}

export async function buscarDetalheVenda(accessToken: string, vendaId: string): Promise<DetalheVenda | null> {
  await requirePermissao('pdv', accessToken)
  const supabase = await createServiceClient()

  const [vendaRes, itensRes, pagamentosRes] = await Promise.all([
    supabase
      .from('vendas')
      .select('id, numero, total, desconto, observacoes, created_at, vendedor_nome, forma_pagamento_id, deposito_id')
      .eq('id', vendaId)
      .maybeSingle(),
    supabase
      .from('itens_venda')
      .select('quantidade, preco_unitario, total_item, produtos(nome)')
      .eq('venda_id', vendaId),
    supabase
      .from('pagamentos_venda')
      .select('forma_pagamento_id')
      .eq('venda_id', vendaId),
  ])

  if (!vendaRes.data) return null
  const v = vendaRes.data as { id: string; numero: number | null; total: number; desconto: number | null; observacoes: string | null; created_at: string; vendedor_nome: string | null; forma_pagamento_id: string | null; deposito_id: string | null }

  // Formas de pagamento reais (pagamento misto via pagamentos_venda;
  // fallback p/ forma_pagamento_id em vendas antigas)
  const formaIds = [...new Set(
    ((pagamentosRes.data ?? []) as { forma_pagamento_id: string | null }[])
      .map((p) => p.forma_pagamento_id)
      .filter((id): id is string => !!id)
  )]
  if (formaIds.length === 0 && v.forma_pagamento_id) formaIds.push(v.forma_pagamento_id)

  const [formasRes, depositoRes] = await Promise.all([
    formaIds.length
      ? supabase.from('formas_pagamento').select('nome').in('id', formaIds)
      : Promise.resolve({ data: [] }),
    v.deposito_id
      ? supabase.from('depositos').select('nome').eq('id', v.deposito_id).maybeSingle()
      : Promise.resolve({ data: null }),
  ])
  const formaNome = ((formasRes as { data: { nome: string }[] | null }).data ?? [])
    .map((f) => f.nome).join(' + ') || null

  return {
    id: v.id,
    numero: v.numero,
    total: v.total,
    desconto: v.desconto ?? 0,
    created_at: v.created_at,
    vendedor_nome: v.vendedor_nome ?? null,
    deposito_nome: (depositoRes as { data: { nome: string } | null }).data?.nome ?? null,
    observacoes: v.observacoes,
    forma_pagamento_nome: formaNome,
    itens: ((itensRes.data ?? []) as unknown as { quantidade: number; preco_unitario: number; total_item: number; nome: string | null; produtos: { nome: string } | null }[]).map((i) => ({
      nome: i.produtos?.nome ?? i.nome ?? '—',
      quantidade: i.quantidade,
      preco_unitario: i.preco_unitario,
      total_item: i.total_item,
    })),
  }
}

// 2ª via: remonta o snapshot do cupom a partir de uma venda salva (mesma forma
// que o snap gerado na finalização), pra reimprimir do modal de vendas.
export interface CupomSnap {
  pedidoApp?: { pedidoId: string; unidade: string } | null
  numero: number | null
  itens: { codigo: string | null; nome: string; quantidade: number; preco_unitario: number; prateleira: string | null }[]
  pagamentos: { forma_nome: string; valor: number; taxa: number; parcelas: number; status: string }[]
  cliente: string | null; clienteTelefone: string | null; clienteEndereco: string | null
  /** aviso que sai impresso no cupom (o cliente vê) — nunca mensagem interna */
  avisoNota?: string | null
  vendedor: string | null; deposito: string | null
  loja: string | null; lojaRazao: string | null; lojaCnpj: string | null; lojaIE: string | null
  lojaEndereco: string | null; lojaTelefone: string | null; lojaLogo: string | null; lojaTermos: string | null
  desconto: number; horario: string
}

export async function buscarCupomVenda(accessToken: string, vendaId: string): Promise<CupomSnap | null> {
  await requirePermissao('pdv', accessToken)
  const supabase = await createServiceClient()
  const { data: origem, error: erroOrigem } = await supabase.from('pedidos_app_atendimentos')
    .select('pedido_id,unidade').eq('venda_id', vendaId).maybeSingle()
  if (erroOrigem) throw new Error('Não foi possível conferir a origem do cupom.')
  const { data: v } = await supabase
    .from('vendas')
    .select('numero, total, desconto, observacoes, created_at, vendedor_nome, pessoa_id, deposito_id')
    .eq('id', vendaId).maybeSingle()
  if (!v) return null

  const [itensRes, pagsRes, depRes, cliRes] = await Promise.all([
    supabase.from('itens_venda').select('quantidade, preco_unitario, total_item, nome, produtos(nome, codigo, prateleira)').eq('venda_id', vendaId),
    supabase.from('pagamentos_venda').select('valor, taxa, parcelas, status, formas_pagamento(nome)').eq('venda_id', vendaId),
    v.deposito_id ? supabase.from('depositos').select('nome, loja_id').eq('id', v.deposito_id).maybeSingle() : Promise.resolve({ data: null }),
    v.pessoa_id ? supabase.from('pessoas').select('nome, telefone, endereco, bairro, cidade, estado, cep, aviso_nota').eq('id', v.pessoa_id).maybeSingle() : Promise.resolve({ data: null }),
  ])
  const dep = (depRes as { data: { nome: string | null; loja_id: string | null } | null }).data
  const { data: loja } = dep?.loja_id
    ? await supabase.from('lojas').select('nome, razao_social, cnpj, inscricao_estadual, endereco, numero, complemento, bairro, cidade, uf, cep, whatsapp, telefone, logo_url, termos_venda').eq('id', dep.loja_id).maybeSingle()
    : { data: null }

  const cli = (cliRes as { data: { nome: string; telefone: string | null; endereco: string | null; bairro: string | null; cidade: string | null; estado: string | null; cep: string | null; aviso_nota: string | null } | null }).data
  const clienteEndereco = cli
    ? ([cli.endereco, cli.bairro, cli.cidade && cli.estado ? `${cli.cidade}/${cli.estado}` : (cli.cidade ?? cli.estado), cli.cep].filter(Boolean).join(', ') || null)
    : null
  const lojaEndereco = loja
    ? ([[loja.endereco, loja.numero].filter(Boolean).join(', '), loja.complemento, loja.bairro,
        loja.cidade && loja.uf ? `${loja.cidade}/${loja.uf}` : (loja.cidade ?? loja.uf), loja.cep ? `CEP: ${loja.cep}` : null].filter(Boolean).join(' - ') || null)
    : null

  return {
    numero: v.numero,
    itens: ((itensRes.data ?? []) as unknown as { quantidade: number; preco_unitario: number; total_item: number; nome: string | null; produtos: { nome: string; codigo: string | null; prateleira: string | null } | null }[])
      .map((i) => ({ codigo: i.produtos?.codigo ?? null, nome: i.produtos?.nome ?? i.nome ?? '—', quantidade: i.quantidade, preco_unitario: i.quantidade ? i.total_item / i.quantidade : i.preco_unitario, prateleira: i.produtos?.prateleira ?? null })),
    pagamentos: ((pagsRes.data ?? []) as unknown as { valor: number; taxa: number | null; parcelas: number | null; status: string | null; formas_pagamento: { nome: string } | null }[])
      .map((p) => ({ forma_nome: p.formas_pagamento?.nome ?? '—', valor: Number(p.valor) || 0, taxa: Number(p.taxa) || 0, parcelas: p.parcelas ?? 1, status: p.status ?? 'pago' })),
    cliente: cli?.nome ?? null,
    clienteTelefone: cli?.telefone ?? null,
    avisoNota: cli?.aviso_nota ?? null,
    clienteEndereco,
    vendedor: v.vendedor_nome ?? null,
    deposito: dep?.nome ?? null,
    loja: loja?.nome ?? null,
    lojaRazao: loja?.razao_social ?? null,
    lojaCnpj: loja?.cnpj ?? null,
    lojaIE: loja?.inscricao_estadual ?? null,
    lojaEndereco,
    lojaTelefone: loja?.whatsapp ?? loja?.telefone ?? null,
    lojaLogo: loja?.logo_url ?? null,
    lojaTermos: loja?.termos_venda ?? null,
    desconto: Number(v.desconto) || 0,
    pedidoApp: origem ? { pedidoId: origem.pedido_id, unidade: origem.unidade } : null,
    horario: new Date(v.created_at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'America/Sao_Paulo' }),
  }
}

// Resolve em qual conta o dinheiro do fiado recebido cai, a partir do texto da forma.
// A regra é UMA no sistema (lib/conta-da-forma.ts) — antes havia uma cópia aqui e
// outra na OS, e as duas divergiam do Financeiro: dinheiro ia para a conta "Caixa"
// aqui e para lugar nenhum lá.
async function contaDaFormaTexto(supabase: Awaited<ReturnType<typeof createServiceClient>>, texto: string, lojaId?: string | null): Promise<string | null> {
  return contaDaFormaComum(supabase, texto, lojaId)
}


// Os recebimentos de crediário RETORNAM o erro em vez de lançar. Em produção o Next
// CENSURA a mensagem de qualquer erro lançado numa server action (vira o texto genérico
// "An error occurred in the Server Components render…"), escondendo o motivo real —
// tipicamente "Sessão expirada, recarregue (F5)" com o PDV aberto o dia todo. Retornando,
// a operadora enxerga o motivo de verdade e sabe o que fazer.
export type ResultadoReceb =
  | { ok: true; quitado?: boolean; novoValor?: number; pagamentos?: { id: string; valor: number; quitado: boolean }[] }
  | { ok: false; erro: string }

export async function pagarLancamentos(
  accessToken: string,
  alocacoes: { id: string; valor: number }[],
  formaPagamento: string,
  operacaoId: string,
  lojaId?: string | null,
): Promise<ResultadoReceb> {
  if (alocacoes.length === 0) return { ok: true }
  if (!formaFoiEscolhida(formaPagamento)) return { ok: false, erro: 'Escolha uma forma de pagamento.' }
  try {
    await requirePermissao('crediario_receber', accessToken)
    const supabase = await createServiceClient()
    const contaId = await contaDaFormaTexto(supabase, formaPagamento, lojaId)
    const linhas = alocacoes.map((a) => ({ id: a.id, valor: Math.round(Number(a.valor) * 100) / 100 })).filter((a) => a.valor > 0)
    const { data, error } = await supabase.rpc('receber_lancamentos_lote', {
      p_operacao_id: operacaoId,
      p_alocacoes: linhas,
      p_forma: formaPagamento,
      p_conta_id: contaId,
      p_loja_id: lojaId || null,
    })
    if (error) throw new Error(error.message)
    return { ok: true, pagamentos: (data?.pagamentos ?? []) as { id: string; valor: number; quitado: boolean }[] }
  } catch (e) {
    return { ok: false, erro: e instanceof Error && e.message ? e.message : 'Erro ao registrar pagamento.' }
  }
}

// Nome legível do operador (perfil) pra gravar no histórico do vale. Cai no e-mail
// quando não há perfil — mesmo padrão do vendedor em finalizarVenda.
async function nomeDoUsuario(
  supabase: Awaited<ReturnType<typeof createServiceClient>>,
  usuario: { id: string; email: string | null },
): Promise<string> {
  const { data: perfil } = await supabase.from('perfis').select('nome').eq('id', usuario.id).maybeSingle()
  return (perfil as { nome?: string } | null)?.nome ?? usuario.email ?? ''
}

// VALE-CRÉDITO em lote — mesma RPC atômica do vale avulso, pra várias notas de uma
// vez. Não passa por caixa nem conta: a RPC debita o saldo e abate as dívidas.
export async function pagarLancamentosVale(
  accessToken: string,
  alocacoes: { id: string; valor: number }[],
  pessoaId: string,
  operacaoId: string,
  lojaId: string,
): Promise<ResultadoReceb> {
  if (alocacoes.length === 0) return { ok: true }
  try {
    const usuario = await requirePermissao('crediario_receber', accessToken)
    const supabase = await createServiceClient()
    const usuarioNome = await nomeDoUsuario(supabase, usuario)
    const linhas = alocacoes.map((a) => ({ id: a.id, valor: Math.round(Number(a.valor) * 100) / 100 })).filter((a) => a.valor > 0)
    const { data, error } = await supabase.rpc('receber_fiados_vale', {
      p_pessoa_id: pessoaId,
      p_alocacoes: linhas,
      p_operacao_id: operacaoId,
      p_loja_id: lojaId,
      p_usuario: usuarioNome,
    })
    if (error) throw new Error(error.message)
    return { ok: true, pagamentos: (data?.pagamentos ?? []) as { id: string; valor: number; quitado: boolean }[] }
  } catch (e) {
    return { ok: false, erro: e instanceof Error && e.message ? e.message : 'Erro ao usar o vale-crédito.' }
  }
}

export async function registrarPagamentoParcial(
  accessToken: string,
  id: string,
  valorPago: number,
  formaPagamento: string,
  lojaId?: string | null,
): Promise<ResultadoReceb> {
  try {
    await requirePermissao('crediario_receber', accessToken)
    const supabase = await createServiceClient()

    // Nome só pra descrever o movimento de caixa — o incremento do valor_pago é
    // ATÔMICO no RPC (duas abas recebendo o MESMO fiado não perdem mais um update).
    const { data: lanc } = await supabase.from('lancamentos').select('pessoa_nome').eq('id', id).maybeSingle()
    const contaId = await contaDaFormaTexto(supabase, formaPagamento, lojaId)

    const novoRegistro = { valor: valorPago, forma: formaPagamento, data: new Date().toISOString() }
    const { data, error } = await supabase.rpc('receber_fiado_reais', {
      p_lancamento_id: id,
      p_valor: valorPago,
      p_forma: formaPagamento,
      p_historico: [novoRegistro],
      p_conta_id: contaId,
      p_loja_id: lojaId ?? null,
    })
    if (error) throw new Error(error.message)
    const quitado = (data as { quitado?: boolean } | null)?.quitado ?? false

    await registrarNoCaixa(supabase, lojaId, valorPago, formaPagamento, `Fiado recebido — ${lanc?.pessoa_nome ?? 'cliente'}`, id, 'pdv')

    return { ok: true, quitado }
  } catch (e) {
    return { ok: false, erro: e instanceof Error && e.message ? e.message : 'Erro ao registrar pagamento.' }
  }
}

// RECEBIMENTO MISTO — quitar um fiado com VÁRIAS formas de uma vez (ex: metade em
// dinheiro, metade no Pix), igual o PDV faz na venda. Antes só dava uma forma por
// recebimento, então a menina tinha que registrar dois recebimentos e o histórico ficava
// confuso. Aqui cada forma:
//   - vira uma linha no historico_pagamentos (detalhe preservado)
//   - entra separada no caixa (dinheiro na gaveta, Pix na linha do Pix) via registrarNoCaixa
// e o valor_pago sobe pela SOMA. Quita se cobrir o total.
const FORMA_VALE_TXT = 'Vale Crédito'

export async function registrarPagamentoMisto(
  accessToken: string,
  id: string,
  pagamentos: { forma: string; valor: number }[],
  lojaId?: string | null,
  pessoaId?: string | null,
  operacaoId?: string,
): Promise<ResultadoReceb> {
  try {
    const usuario = await requirePermissao('crediario_receber', accessToken)
    const supabase = await createServiceClient()
    const usuarioNome = await nomeDoUsuario(supabase, usuario)

    const linhas = (pagamentos ?? [])
      .map((p) => ({ forma: (p.forma || '').trim(), valor: Math.round((Number(p.valor) || 0) * 100) / 100 }))
      .filter((p) => p.forma && p.valor > 0)
    if (linhas.length === 0) throw new Error('Informe ao menos uma forma com valor.')

    const somaVale = Math.round(linhas.filter((p) => p.forma === FORMA_VALE_TXT).reduce((s, p) => s + p.valor, 0) * 100) / 100
    const linhasReais = linhas.filter((p) => p.forma !== FORMA_VALE_TXT)
    if (somaVale > 0 && !pessoaId) throw new Error('Cliente não identificado pra usar vale-crédito.')

    const { data: lanc, error: errBusca } = await supabase
      .from('lancamentos')
      .select('valor, valor_pago, historico_pagamentos, pessoa_nome')
      .eq('id', id)
      .single()
    if (errBusca || !lanc) throw new Error('Lançamento não encontrado.')

    const valor = Number(lanc.valor) || 0
    const pagoAntes = Number(lanc.valor_pago) || 0
    const restante = Math.round((valor - pagoAntes) * 100) / 100
    const totalPago = Math.round(linhas.reduce((s, p) => s + p.valor, 0) * 100) / 100
    // trava: não deixar receber mais do que o cliente deve (viraria crédito fantasma no caixa)
    if (totalPago > restante + 0.01) {
      throw new Error(`Total das formas (${totalPago.toFixed(2)}) maior que o saldo devedor (${restante.toFixed(2)}).`)
    }
    const quitado = Math.round((pagoAntes + totalPago) * 100) / 100 >= valor - 0.01

    // VALE primeiro, atômico (débito do saldo + baixa do fiado na MESMA RPC). Se o
    // saldo não cobrir, a RPC recusa e nada deste recebimento é aplicado — sem
    // estado parcial de vale debitado e dinheiro contado na gaveta.
    if (somaVale > 0) {
      const { error: erroCredito } = await supabase.rpc('receber_fiados_vale', {
        p_pessoa_id: pessoaId,
        p_alocacoes: [{ id, valor: somaVale }],
        p_operacao_id: operacaoId ?? crypto.randomUUID(),
        p_loja_id: lojaId,
        p_usuario: usuarioNome,
      })
      if (erroCredito) throw new Error(erroCredito.message)
    }

    // Formas REAIS (dinheiro/PIX/cartão): abatem o fiado e caem no caixa. Re-lê o
    // lançamento porque a RPC do vale já subiu o valor_pago.
    const somaReais = Math.round(linhasReais.reduce((s, p) => s + p.valor, 0) * 100) / 100
    if (somaReais > 0) {
      // Nome só pra descrever o movimento de caixa — o incremento é ATÔMICO no RPC.
      const { data: lanc2 } = await supabase.from('lancamentos').select('pessoa_nome').eq('id', id).maybeSingle()
      const contaId = await contaDaFormaTexto(supabase, linhasReais[0].forma, lojaId)
      const agora = new Date().toISOString()
      const novos = linhasReais.map((p) => ({ valor: p.valor, forma: p.forma, data: agora }))
      const formaTxt = somaVale > 0 ? `Vale Crédito + ${linhasReais.map((p) => p.forma).join(' + ')}` : linhasReais.map((p) => p.forma).join(' + ')

      const { error } = await supabase.rpc('receber_fiado_reais', {
        p_lancamento_id: id,
        p_valor: somaReais,
        p_forma: formaTxt,
        p_historico: novos,
        p_conta_id: contaId,
        p_loja_id: lojaId ?? null,
      })
      if (error) throw new Error(error.message)

      for (const p of linhasReais) {
        await registrarNoCaixa(supabase, lojaId, p.valor, p.forma, `Fiado recebido — ${lanc2?.pessoa_nome ?? 'cliente'}`, id, 'pdv')
      }
    }

    return { ok: true, quitado }
  } catch (e) {
    return { ok: false, erro: e instanceof Error && e.message ? e.message : 'Erro ao registrar pagamento.' }
  }
}

// PAGAR FIADO COM VALE-CRÉDITO — débito do saldo + baixa do fiado numa RPC só
// (receber_fiados_vale). Antes era TypeScript em 3 passos sem transação
// (usar_credito_cliente → update → registrarNoCaixa): se o update falhasse
// depois do débito, o vale sumia e a dívida não caía. Vale não é dinheiro
// entrando — não passa por caixa nem conta (conta_id null).
export async function registrarPagamentoValeCredito(
  accessToken: string,
  id: string,
  pessoaId: string,
  valorPago: number,
  lojaId?: string | null,
  operacaoId?: string,
): Promise<ResultadoReceb> {
  try {
    const usuario = await requirePermissao('crediario_receber', accessToken)
    const supabase = await createServiceClient()
    const usuarioNome = await nomeDoUsuario(supabase, usuario)

    const valor = Math.round((Number(valorPago) || 0) * 100) / 100
    if (!(valor > 0)) throw new Error('Valor inválido.')

    const { data, error } = await supabase.rpc('receber_fiados_vale', {
      p_pessoa_id: pessoaId,
      p_alocacoes: [{ id, valor }],
      p_operacao_id: operacaoId ?? crypto.randomUUID(),
      p_loja_id: lojaId,
      p_usuario: usuarioNome,
    })
    if (error) throw new Error(error.message)

    const pagos = (data?.pagamentos ?? []) as { id: string; valor: number; quitado: boolean }[]
    const pago = pagos.find((p) => p.id === id)
    return { ok: true, quitado: pago?.quitado ?? false, pagamentos: pagos }
  } catch (e) {
    return { ok: false, erro: e instanceof Error && e.message ? e.message : 'Erro ao usar o vale-crédito.' }
  }
}

// DESCONTO no fiado — perdoar parte da dívida (arredondar centavos, negociar cobrança).
//
// Desconto NÃO é forma de pagamento, mesmo aparecendo do lado das outras no modal.
// Se ele entrasse como "pagamento" o financeiro registraria dinheiro que nunca entrou
// no caixa — o cliente deve 100, paga 95, e o sistema diria que recebemos 100.
//
// Então o desconto ABATE A DÍVIDA: `valor` cai de 100 pra 95. O `valor_pago` só sobe
// com dinheiro de verdade. Assim o faturamento continua contando só o que entrou.
export async function aplicarDescontoCrediario(
  accessToken: string,
  id: string,
  valorDesconto: number,
  motivo: string,
): Promise<ResultadoReceb> {
  try {
    await requirePermissao('crediario_receber', accessToken)
    const usuario = await requirePermissao('venda_desconto', accessToken)   // perdoar dívida = dar desconto
    if (!(valorDesconto > 0)) return { ok: false, erro: 'Valor do desconto inválido.' }
    // Motivo é obrigatório: é ele que diz se a venda rendeu menos (incentivo) ou se o
    // dinheiro não existe mais (perda). Sem motivo, as duas coisas viram pó no histórico.
    const motivoLimpo = (motivo ?? '').trim()
    if (!motivoLimpo) return { ok: false, erro: 'Escolha o motivo do desconto.' }
    const supabase = await createServiceClient()

    // RPC atômica: FOR UPDATE + abate o valor. Sem ela, duas abas descontando o
    // MESMO fiado ao mesmo tempo liam o mesmo valor e um desconto se perdia.
    const { data, error } = await supabase.rpc('aplicar_desconto_fiado', {
      p_lancamento_id: id,
      p_desconto: valorDesconto,
      p_motivo: motivoLimpo,
    })
    if (error) throw new Error(error.message)
    const res = data as { quitado?: boolean; novo_valor?: number; desconto_aplicado?: number } | null

    // O DESCONTO ENTRA NO RESULTADO DO MÊS.
    //
    // Sem isso o desconto era invisível: abatia a dívida e sumia. Resultado: a venda
    // contou o valor cheio como receita no mês da venda, o dinheiro perdoado nunca
    // entrou, e o resultado do mês ficava acima da realidade para sempre.
    //
    // Vira despesa com data de hoje, SEM conta e SEM caixa: é dinheiro que não entrou,
    // não é dinheiro que saiu da gaveta. A conta do mês já desconta despesa paga, então
    // o resultado passa a refletir o perdão. A categoria segue o motivo
    // (lib/desconto-fiado.ts): incentivo/arredondamento = "Desconto concedido";
    // perdão de dívida = "Perda com fiado".
    const aplicado = Number(res?.desconto_aplicado ?? 0)
    if (res?.quitado !== undefined && aplicado > 0) {
      const { data: origem } = await supabase.from('lancamentos')
        .select('descricao, pessoa_nome, pessoa_id, loja_id')
        .eq('id', id).maybeSingle()
      const o = origem as { descricao?: string | null; pessoa_nome?: string | null; pessoa_id?: string | null; loja_id?: string | null } | null
      const hoje = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
      const categoria = categoriaDoDesconto(motivoLimpo)
      const { error: erroDesp } = await supabase.from('lancamentos').insert({
        id: crypto.randomUUID(),
        descricao: `${categoria} — ${o?.descricao ?? 'fiado'} (${rotuloMotivoDesconto(motivoLimpo)})`,
        valor: aplicado,
        valor_pago: aplicado,
        tipo: 'pagar',
        status: 'pago',
        categoria,
        pessoa_nome: o?.pessoa_nome ?? null,
        pessoa_id: o?.pessoa_id ?? null,
        loja_id: o?.loja_id ?? null,
        conta_id: null,
        forma_pagamento: 'Desconto',
        // quem deu o desconto: o relatório do dono precisa saber a mão que abriu
        criado_por: usuario.id,
        data_competencia: hoje,
        data_vencimento: hoje,
        data_pagamento: hoje,
        updated_at: new Date().toISOString(),
      })
      // Não desfaz o desconto (ele já está aplicado): avisa para lançar na mão, em vez
      // de o resultado do mês ficar errado em silêncio.
      if (erroDesp) return { ok: false, erro: `Desconto aplicado, mas o lançamento no resultado falhou: ${erroDesp.message}` }
    }

    return { ok: true, quitado: res?.quitado ?? false, novoValor: res?.novo_valor }
  } catch (e) {
    return { ok: false, erro: e instanceof Error && e.message ? e.message : 'Erro ao aplicar desconto.' }
  }
}

export interface ItemPedido {
  produto_id: string | null
  nome: string
  quantidade: number
  preco_unitario: number
  codigo: string | null
}

export interface PedidoResumo {
  id: string
  tipo: string
  status: string
  total: number
  created_at: string
  pessoa_id: string | null
  pessoa_nome: string | null
  itens: ItemPedido[]
}

export async function buscarPedidosAbertos(accessToken: string): Promise<PedidoResumo[]> {
  await requirePermissao('pdv', accessToken)
  const supabase = await createServiceClient()
  const { data, error } = await supabase
    .from('pedidos')
    .select(`
      id, tipo, status, total, created_at, pessoa_id,
      pessoa:pessoas(nome),
      itens:itens_pedido(produto_id, quantidade, preco_unitario, nome, produto:produtos(nome, codigo))
    `)
    .in('status', ['rascunho', 'pendente', 'aprovado'])
    .order('created_at', { ascending: false })
    .limit(50)
  if (error) throw new Error(error.message)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (data ?? []).map((p: any) => ({
    id: p.id,
    tipo: p.tipo ?? 'orcamento',
    status: p.status,
    total: p.total ?? 0,
    created_at: p.created_at,
    pessoa_id: p.pessoa_id ?? null,
    pessoa_nome: p.pessoa?.nome ?? null,
    itens: (p.itens ?? []).map((i: any) => ({
      produto_id: i.produto_id,
      nome: i.nome ?? i.produto?.nome ?? 'Produto',
      quantidade: i.quantidade,
      preco_unitario: i.preco_unitario,
      codigo: i.produto?.codigo ?? null,
    })),
  }))
}

export interface VendaResumo {
  id: string
  numero: number | null
  total: number
  desconto: number
  created_at: string
  forma_pagamento_id: string | null
  pessoa_id: string | null
  observacoes: string | null
}

// Buscar as últimas vendas concluídas para consulta no PDV (#9 Buscar Vendas)
export async function buscarVendas(accessToken: string, limite: number = 30): Promise<VendaResumo[]> {
  await requirePermissao('pdv', accessToken)
  const supabase = await createServiceClient()
  const { data, error } = await supabase
    .from('vendas')
    .select('id, numero, total, desconto, created_at, forma_pagamento_id, pessoa_id, observacoes')
    .eq('status', 'concluida')
    .order('created_at', { ascending: false })
    .limit(limite)

  if (error) throw new Error(error.message)
  return (data ?? []) as VendaResumo[]
}
