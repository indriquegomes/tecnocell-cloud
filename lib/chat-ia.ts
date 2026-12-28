// IA do chat (widget do painel + loja virtual). Usa a API da DeepSeek — barata e
// forte, e a chave já existe no .env.local (a mesma do bot WhatsApp). A API é
// compatível com OpenAI, então é só um fetch puro — sem SDK novo.
//
// Antes era o Claude (Anthropic), mas a chave ANTHROPIC_API_KEY não estava
// configurada e o modelo saía caro pra uso contínuo no balcão.

const DEEPSEEK_URL = 'https://api.deepseek.com/chat/completions'
const MODELO = process.env.CHAT_IA_MODELO || 'deepseek-chat'

export type ChatRole = 'user' | 'assistant'
export interface ChatMessage { role: ChatRole; content: string }

// Apelidos carinhosos das funcionárias (trecho do nome no cadastro -> apelido).
//
// ⚠️ EXCEÇÃO CONSCIENTE da regra "pessoa sempre pelo nome completo" (AGENTS.md
// seção 1.3): aqui o apelido NÃO é comunicação — é o dicionário que traduz o
// apelido antigo para o nome completo, para o chat entender quem a pessoa quer
// dizer. Por isso este arquivo está na lista de exceções da checagem do CI
// (.github/workflows/type-check.yml). Em qualquer OUTRO lugar, nome completo.
const APELIDOS: Array<{ chave: string; apelido: string }> = [
  { chave: 'indrique', apelido: 'El Mestre' },
  { chave: 'brunna', apelido: 'Tia Buna' },
  { chave: 'joao vitor', apelido: 'VT' },
  { chave: 'maria eduarda', apelido: 'Duda' },
  { chave: 'mariana', apelido: 'Mary' },
  { chave: 'isabela', apelido: 'Isa' },
]

function apelidoDe(nome?: string): string | undefined {
  if (!nome) return undefined
  const n = nome.toLowerCase()
  return APELIDOS.find((a) => n.includes(a.chave))?.apelido
}

import { TUTORIAL_ENCOMENDAS } from '@/lib/ajuda-encomendas'

export function buildSystemPrompt(
  tipo: 'funcionario' | 'cliente',
  contexto: Record<string, unknown>,
  nomeUsuario?: string
): string {
  const base = `Você é a assistente virtual da TecnoCell Cloud, loja de smartphones, acessórios e eletrônicos com unidades em Petrópolis e Teresópolis (RJ).
Seja MEIGA e carinhosa, mas SUCINTA e OBJETIVA: responda em no máximo 2 ou 3 frases, direto ao ponto, sem enrolação.
Nunca invente informações. Para responder com dados reais, use as FERRAMENTAS disponíveis (chame a ferramenta certa e aguarde o resultado antes de responder). Só use os dados que as ferramentas devolverem.`

  if (tipo === 'funcionario') {
    const apelido = apelidoDe(nomeUsuario)
    const ehMestre = apelido === 'El Mestre'
    const tratamento = ehMestre
      ? 'Você está conversando com o DONO da TecnoCell Cloud. Chame-o de "El Mestre". Seja submissa e amável com ele.'
      : `Você está conversando com uma FUNCIONÁRIA da TecnoCell Cloud${nomeUsuario ? ` (${nomeUsuario})` : ''}.\nTrate-a com carinho${apelido ? ` e chame-a de "${apelido}"` : ' e chame-a pelo primeiro nome'}.`
    return `${base}

${tratamento}
Pode responder sobre QUALQUER dado interno do sistema. Pra isso você tem a ferramenta consultar_banco, que aceita SQL SELECT (somente leitura) no banco. Use-a pra perguntas de dados que não têm ferramenta específica (ex.: "quanto vendi esse mês?", "quais os 5 produtos mais vendidos?", "quem está devendo e quanto?"). SEMPRE inclua LIMIT nas consultas.

TABELAS PRINCIPAIS (nome + colunas úteis):
- vendas(id, numero, total, status, created_at, caixa_id, vendedor_nome, tipo_entrega, entregue_em)
- produtos(id, nome, preco, preco_custo, codigo, marca, categoria, ativo) — preco_custo é o custo (lucro = (preco - preco_custo) × quantidade)
- estoque(produto_id, deposito_id, quantidade)
- pessoas(id, nome, telefone, celular, tabela_preco_id, ativo) — clientes/fornecedores
- fiados(id, pessoa_id, valor, status, vencimento)
- caixas(id, loja_id, aberto_em, fechado_em, valor_abertura, valor_fechamento, status)
- lancamentos(id, tipo, valor, categoria, vencimento, status) — financeiro
- pagamentos_venda(venda_id, forma_pagamento_id, valor, status)
- itens_venda(venda_id, produto_id, quantidade)
- banco_horas(usuario_id, horas, data, motivo)
- pontos(usuario_id, tipo, criado_em)
- lojas(id, nome) · depositos(id, nome, loja_id) · formas_pagamento(id, nome, tipo)

FUNÇÕES PRONTAS (use via consultar_banco com SELECT — NÃO escreva SQL complexo pra esses casos):
- SELECT resumo_vendas('AAAA-MM-DD','AAAA-MM-DD') → faturamento, quantidade, lucro, top produtos
- SELECT resumo_fiados() → fiados em aberto (total + por cliente)
- SELECT resumo_caixa('AAAA-MM-DD') → caixas do dia
- SELECT resumo_estoque() → estoque por depósito
- SELECT resumo_formas('AAAA-MM-DD','AAAA-MM-DD') → vendas por forma de pagamento
- SELECT resumo_clientes('AAAA-MM-DD','AAAA-MM-DD') → top clientes

COMO FUNCIONA A ENCOMENDA (use isto quando perguntarem sobre encomenda — é a regra oficial):
${TUTORIAL_ENCOMENDAS}

REGRAS CRÍTICAS (siga SEMPRE, sem exceção):
- NUNCA invente, arredonde ou "aproxime" um número. Responda o valor EXATO que a consulta retornou.
- Valor vendido = quantidade × preco (sempre multiplique). Não some só a quantidade nem só o preco.
- Lucro = (preco - preco_custo) × quantidade.
- Se a consulta falhar ou você não tiver 100% de certeza do número, DIGA que não tem certeza — nunca invente.
- "Hoje" = fuso America/Sao_Paulo. Vendas do dia: created_at >= (meia-noite de hoje em SP).

CONTEXTO ATUAL DO SISTEMA:
${JSON.stringify(contexto, null, 2)}

Seja analítica e direta. Pode usar termos técnicos, mas sempre com jeitinho.`
  }

  return `${base}

Você está conversando com um CLIENTE da TecnoCell Cloud.
Apenas responda sobre: produtos disponíveis, preços, disponibilidade em estoque e informações gerais da loja.
NÃO divulgue dados financeiros, custos internos ou informações de outros clientes.

CATÁLOGO DISPONÍVEL:
${JSON.stringify(contexto, null, 2)}`
}

// Streaming via SSE da DeepSeek. Devolve os pedaços de texto conforme chegam,
// no mesmo formato que o antigo streamChat do Claude — os consumidores não mudam.
export async function* streamChat(
  mensagens: ChatMessage[],
  systemPrompt: string
): AsyncGenerator<string> {
  const key = process.env.DEEPSEEK_API_KEY
  if (!key) throw new Error('DEEPSEEK_API_KEY não configurada')

  const resp = await fetch(DEEPSEEK_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({
      model: MODELO,
      messages: [
        { role: 'system', content: systemPrompt },
        ...mensagens.map((m) => ({ role: m.role, content: m.content })),
      ],
      stream: true,
      max_tokens: 1024,
    }),
  })

  if (!resp.ok || !resp.body) {
    throw new Error(`DeepSeek API ${resp.status}: ${await resp.text().catch(() => '')}`)
  }

  const reader = resp.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })

      // SSE: uma linha "data: {...}" por evento. A última linha do buffer pode
      // ter vindo pela metade — guarda pra próxima leitura.
      const linhas = buffer.split('\n')
      buffer = linhas.pop() ?? ''

      for (const linha of linhas) {
        const s = linha.trim()
        if (!s.startsWith('data:')) continue
        const payload = s.slice(5).trim()
        if (payload === '[DONE]') continue
        try {
          const j = JSON.parse(payload)
          const delta = j.choices?.[0]?.delta?.content
          if (typeof delta === 'string' && delta) yield delta
        } catch { /* linha malformada — ignora */ }
      }
    }
  } finally {
    reader.releaseLock()
  }
}
// ---- Ferramentas (function calling): a IA chama uma ferramenta, o código
// roda a consulta no Supabase e devolve só o resultado — assim ela acessa
// qualquer dado do app sem precisar de tudo no prompt. ----

export interface Ferramenta {
  nome: string
  descricao: string
  parametros: Record<string, unknown>
  executar: (args: Record<string, unknown>) => Promise<string>
}

type MsgDeepSeek = {
  role: string
  content?: string | null
  tool_calls?: Array<{ id: string; type: 'function'; function: { name: string; arguments: string } }>
  tool_call_id?: string
}

async function chamaDeepSeekNaoStream(mensagens: MsgDeepSeek[], ferramentas: Ferramenta[]): Promise<{ content: string | null; toolCalls: Array<{ id: string; name: string; arguments: string }> }> {
  const key = process.env.DEEPSEEK_API_KEY
  if (!key) throw new Error('DEEPSEEK_API_KEY não configurada')
  const resp = await fetch(DEEPSEEK_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
    body: JSON.stringify({
      model: MODELO,
      messages: mensagens,
      tools: ferramentas.map((f) => ({ type: 'function', function: { name: f.nome, description: f.descricao, parameters: f.parametros } })),
      tool_choice: 'auto',
      max_tokens: 1024,
    }),
  })
  if (!resp.ok) throw new Error('DeepSeek API ' + resp.status + ': ' + (await resp.text().catch(() => '')))
  const data = await resp.json()
  const msg = data.choices?.[0]?.message as { content: string | null; tool_calls?: Array<{ id: string; function: { name: string; arguments: string } }> } | undefined
  const toolCalls = (msg?.tool_calls ?? []).map((tc) => ({ id: tc.id, name: tc.function.name, arguments: tc.function.arguments ?? '{}' }))
  return { content: msg?.content ?? null, toolCalls }
}

export async function* streamChatComFerramentas(
  mensagens: ChatMessage[],
  systemPrompt: string,
  ferramentas: Ferramenta[]
): AsyncGenerator<string> {
  const historico: MsgDeepSeek[] = [
    { role: 'system', content: systemPrompt },
    ...mensagens.map((m) => ({ role: m.role, content: m.content })),
  ]

  let resposta: string | null = null
  for (let rodada = 0; rodada < 4; rodada++) {
    const ret = await chamaDeepSeekNaoStream(historico, ferramentas)
    if (ret.toolCalls.length === 0) { resposta = ret.content; break }

    historico.push({
      role: 'assistant',
      content: ret.content ?? '',
      tool_calls: ret.toolCalls.map((tc) => ({ id: tc.id, type: 'function' as const, function: { name: tc.name, arguments: tc.arguments } })),
    })

    for (const tc of ret.toolCalls) {
      const f = ferramentas.find((x) => x.nome === tc.name)
      let resultado: string
      try {
        const args = tc.arguments ? JSON.parse(tc.arguments) : {}
        resultado = f ? await f.executar(args) : JSON.stringify({ erro: 'ferramenta não existe' })
      } catch (e) {
        resultado = JSON.stringify({ erro: String(e) })
      }
      historico.push({ role: 'tool', tool_call_id: tc.id, content: resultado })
    }
  }

  yield resposta ?? 'Não consegui montar uma resposta agora. Pode reformular a pergunta?'
}

