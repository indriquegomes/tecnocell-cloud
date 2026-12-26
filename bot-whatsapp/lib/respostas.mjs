// Respostas automáticas do WhatsApp de atendimento.
//
// ADICIONAR RESPOSTA NOVA = acrescentar um item em REGRAS. Nada mais.
// A primeira regra que casar responde; se nenhuma casar, o bot fica em SILÊNCIO
// (quem responde é a equipe, na mão). Grupo nunca é respondido — isso é tratado
// em atendimento.mjs, antes de chegar aqui.
//
// casa(texto) recebe o texto JÁ normalizado (minúsculo, sem acento) e tem que ser
// barato e determinístico: quem decide se a mensagem é do assunto da regra é a
// regra, não IA. responde({ loja }) pode ir no banco e devolve null quando não dá
// pra responder — calar é melhor do que mandar informação errada pro cliente.
import { createClient } from '@supabase/supabase-js'
import { env } from '../../bot/lib/env.mjs'

// Cliente criado sob demanda: o teste daqui (e o PC sem .env.local) importa este
// módulo sem precisar de credencial só pra exercitar as regras.
let _sb = null
const sb = () => (_sb ??= createClient(env('NEXT_PUBLIC_SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY')))

export function normaliza(texto) {
  return (texto || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()
}

// ---------------------------------------------------------------- PIX da loja
// Duas fontes, nesta ordem:
//
// 1. "PIX do dia" da loja: escolhido no app em Financeiro → Contas
//    (`configuracoes` chave `pix_do_dia:<loja_id>`). É o que permite mandar o
//    cliente pagar direto num fornecedor (ex.: H2O) ou na conta da loja, e trocar
//    isso várias vezes no dia.
// 2. Sem escolha: a conta bancária da loja (contas.chave_pix). As contas chamadas
//    "PIX" estão arquivadas e vazias — não são elas.
//
// A chave em si é lida do cadastro na hora (conta ou chave do fornecedor), não da
// cópia gravada na configuração: corrigir a chave vale sem reescolher o destino.
//
// Cache curto de 10s de propósito: o dono troca a chave mais de uma vez no dia e a
// próxima pergunta de PIX já tem que receber a chave nova. 10s é o atraso máximo
// (era 60s, e nesse minuto saía a chave antiga para o cliente); reiniciar o bot
// (pm2 restart) zera o cache na hora.
const TTL_PIX_MS = 10 * 1000
const cachePix = new Map() // slug -> { chave, titular, em, origem }
const avisoContaDuplicada = new Map()

// Qual conta da loja fornece a chave. "ARQUIVADA" no nome é conta morta que ficou
// no cadastro: nunca deve ganhar de uma conta viva. Conta desativada no app também
// não é "a que recebe". Empate sai na ordem alfabética e vira aviso no log — o
// certo é UMA conta viva com chave por loja.
export function escolheConta(contas) {
  const comChave = (contas ?? []).filter((c) => c?.chave_pix)
  if (comChave.length === 0) return null
  const naoArquivada = comChave.filter((c) => !/arquivad/i.test(c.nome || ''))
  const viva = naoArquivada.filter((c) => c.ativa !== false)
  const conta = viva[0] ?? naoArquivada[0] ?? comChave[0]
  return { conta, total: comChave.length, inativa: conta.ativa === false }
}

// Resolve o "PIX do dia" escolhido no app. Devolve null quando não há escolha, ou
// quando a escolha não resolve mais (conta/chave apagada, chave em branco) — aí o
// chamador cai na conta da loja.
async function pixDoDia(loja) {
  const { data: cfg, error: errCfg } = await sb().from('configuracoes')
    .select('valor')
    .eq('chave', `pix_do_dia:${loja.id}`)
    .maybeSingle()
  if (errCfg) {
    console.error(`[atend] falha ao ler o PIX do dia: ${errCfg.message}`)
    return null
  }
  const escolha = cfg?.valor
  if (!escolha?.opcao_id) return null

  const [tipo, id] = String(escolha.opcao_id).split(':')
  if (tipo === 'conta') {
    const { data } = await sb().from('contas').select('nome, chave_pix, titular').eq('id', id).maybeSingle()
    if (!data?.chave_pix) return { invalido: `a conta do PIX do dia não tem mais chave (${escolha.rotulo})` }
    return { chave: data.chave_pix, titular: data.titular || null, rotulo: escolha.rotulo, origem: 'pix_do_dia' }
  }
  if (tipo === 'chave') {
    const { data } = await sb().from('pessoa_chaves_pix').select('chave, favorecido').eq('id', id).maybeSingle()
    if (!data?.chave) return { invalido: `a chave do PIX do dia não existe mais (${escolha.rotulo})` }
    return { chave: data.chave, titular: data.favorecido || escolha.titular || null, rotulo: escolha.rotulo, origem: 'pix_do_dia' }
  }
  // pessoa:<id> = chave guardada no próprio cadastro (pessoas.chave_pix). É a forma
  // que o botão "PIX do dia para esta conta" usa quando o fornecedor não tem chave
  // na tabela de chaves extras.
  if (tipo === 'pessoa') {
    const { data } = await sb().from('pessoas').select('nome, chave_pix').eq('id', id).maybeSingle()
    if (!data?.chave_pix) return { invalido: `a pessoa do PIX do dia não tem mais chave (${escolha.rotulo})` }
    return { chave: data.chave_pix, titular: data.nome || escolha.titular || null, rotulo: escolha.rotulo, origem: 'pix_do_dia' }
  }
  return { invalido: `PIX do dia com formato desconhecido (${escolha.opcao_id})` }
}

async function chavePix(loja) {
  const cache = cachePix.get(loja.slug)
  if (cache && Date.now() - cache.em < TTL_PIX_MS) return cache

  const doDia = await pixDoDia(loja)
  if (doDia?.invalido) {
    console.error(`[atend] PIX do dia de ${loja.nome} ignorado: ${doDia.invalido}. Usando a conta da loja.`)
  }
  if (doDia?.chave) {
    const novo = { chave: doDia.chave, titular: doDia.titular, em: Date.now(), origem: 'pix_do_dia' }
    cachePix.set(loja.slug, novo)
    console.log(`[atend] PIX do dia de ${loja.nome}: ${novo.chave} (${doDia.rotulo})`)
    return novo
  }

  const { data, error } = await sb().from('contas')
    .select('nome, chave_pix, titular, ativa')
    .eq('loja_id', loja.id)
    .not('chave_pix', 'is', null)
    .order('nome')
    .limit(5)
  if (error) {
    console.error(`[atend] falha ao ler a chave PIX no Supabase: ${error.message}`)
    return cache ?? null // segue com o que já tinha, se tinha
  }
  const escolha = escolheConta(data)
  if (!escolha) {
    if (!cache) console.error(`[atend] nenhuma conta de ${loja.nome} tem chave PIX cadastrada — não vou responder PIX até cadastrarem`)
    return null
  }
  if (escolha.total > 1 || escolha.inativa) {
    const agora = Date.now()
    if (agora - (avisoContaDuplicada.get(loja.slug) || 0) > 10 * 60 * 1000) {
      avisoContaDuplicada.set(loja.slug, agora)
      if (escolha.inativa) {
        console.error(`[atend] a única conta de ${loja.nome} com chave PIX está DESATIVADA no app ("${escolha.conta.nome}"). Estou usando essa mesma chave, mas o certo é cadastrar uma conta viva da loja com a chave.`)
      } else {
        console.error(`[atend] ${escolha.total} contas de ${loja.nome} têm chave PIX (${(data ?? []).map((c) => c.nome).join(', ')}). Vou usar "${escolha.conta.nome}" — deixe UMA só com chave para não ter dúvida de qual o cliente recebe.`)
      }
    }
  }
  const novo = { chave: escolha.conta.chave_pix, titular: escolha.conta.titular || null, em: Date.now() }
  cachePix.set(loja.slug, novo)
  console.log(`[atend] chave PIX de ${loja.nome} carregada (conta "${escolha.conta.nome}"): ${novo.chave}`)
  return novo
}

export function textoPix(p) {
  return `💠 Chave PIX da loja:\n${p.chave}${p.titular ? `\nTitular: ${p.titular}` : ''}\n\nEnvie o comprovante completo e atenção ao nome do PIX. Obrigado!`
}

// ------------------------------------------------------ horários de entrega
// Um jogo por loja, em `configuracoes` chave `entregas:<loja_id>` (editado em
// Configurações → Horários de entrega). Sem cadastro para a loja = silêncio: melhor
// calar do que mandar horário errado.
export function textoEntregas(dados) {
  const zonas = (dados?.zonas ?? []).filter((z) => (z.semana || '').trim() || (z.sabado || '').trim())
  if (zonas.length === 0) return null
  const lista = (s) => String(s || '').split(',').map((x) => x.trim()).filter(Boolean).join(' - ')
  const linhas = ['📦 HORÁRIO DE ENTREGAS', '']
  const semana = zonas.filter((z) => (z.semana || '').trim())
  const sabado = zonas.filter((z) => (z.sabado || '').trim())
  if (semana.length) {
    linhas.push('🗓️ Segunda a Sexta-feira')
    for (const z of semana) linhas.push(`${z.label}: ${lista(z.semana)}`)
    linhas.push('')
  }
  if (sabado.length) {
    linhas.push('🗓️ Sábado')
    for (const z of sabado) linhas.push(`${z.label}: ${lista(z.sabado)}`)
  }
  return linhas.join('\n').trim()
}

async function entregasDaLoja(loja) {
  const { data, error } = await sb().from('configuracoes')
    .select('valor')
    .eq('chave', `entregas:${loja.id}`)
    .maybeSingle()
  if (error) {
    console.error(`[atend] falha ao ler os horários de entrega: ${error.message}`)
    return null
  }
  const texto = textoEntregas(data?.valor)
  if (!texto) console.log(`[atend] ${loja.nome} não tem horário de entrega cadastrado — vou ficar em silêncio nesse assunto`)
  return texto
}

// ------------------------------------------------ horário de funcionamento da loja
// Padrão da casa: Seg-Sex 08h às 19h, Sáb 08h às 17h, Domingão fechado. Vale para as
// duas lojas e é editável por loja (`configuracoes` chave `horario:<loja_id>`).
export const HORARIO_PADRAO = { semana: '08h às 19h', sabado: '08h às 17h', domingo: 'fechado' }

// Lê o horário da loja (chave horario:<loja_id>), com cache curto. Devolve o objeto
// cru de semana/sabado/domingo; sem cadastro, o padrão.
const cacheHorario = new Map()
export async function horarioDaLojaConfig(loja) {
  const c = cacheHorario.get(loja.slug)
  if (c && Date.now() - c.em < 60 * 1000) return c.valor
  const { data, error } = await sb().from('configuracoes')
    .select('valor')
    .eq('chave', `horario:${loja.id}`)
    .maybeSingle()
  if (error) console.error(`[atend] falha ao ler o horário de funcionamento: ${error.message}`)
  const valor = { ...HORARIO_PADRAO, ...(error ? {} : (data?.valor || {})) }
  cacheHorario.set(loja.slug, { valor, em: Date.now() })
  return valor
}

export function textoHorario(h) {
  const dados = { ...HORARIO_PADRAO, ...(h || {}) }
  const linhas = ['🕒 HORÁRIO DE FUNCIONAMENTO', '']
  if (dados.semana) linhas.push(`Segunda a Sexta: ${dados.semana}`)
  if (dados.sabado) linhas.push(`Sábado: ${dados.sabado}`)
  if (dados.domingo) linhas.push(`Domingo: ${dados.domingo}`)
  return linhas.join('\n').trim()
}

// Janela de funcionamento: "08h às 19h" → [480, 1140] (minutos do dia). Texto com
// "fechado" (ou que não dá para ler) = fechado o dia inteiro.
export function parseFaixa(texto) {
  const t = normaliza(texto || '')
  if (!t || t.includes('fechad') || t.includes('nao abre')) return null
  const m = t.match(/(\d{1,2})\s*h?\s*(?:as|a|-|ate)?\s*(\d{1,2})/)
  if (!m) return null
  const ini = Number(m[1])
  const fim = Number(m[2])
  if (!Number.isFinite(ini) || !Number.isFinite(fim) || fim <= ini) return null
  return [ini * 60, fim * 60]
}

// Está dentro do horário da loja? diaSemana: 0 = domingo … 6 = sábado.
export function dentroDoHorario(horario, diaSemana, minutos) {
  const dados = { ...HORARIO_PADRAO, ...(horario || {}) }
  const faixa = diaSemana === 0 ? parseFaixa(dados.domingo)
    : diaSemana === 6 ? parseFaixa(dados.sabado)
      : parseFaixa(dados.semana)
  if (!faixa) return false
  return minutos >= faixa[0] && minutos < faixa[1]
}

async function horarioDaLoja(loja) {
  return textoHorario(await horarioDaLojaConfig(loja))
}

// --------------------------------------------------------------------- regras
// Ordem importa: a primeira que casar ganha. Regra nova entra no fim, com nome
// curto (é o nome que aparece no log como prova de vida da mensagem).
export const REGRAS = [
  {
    nome: 'pix',
    // "chave" solta é ambígua demais (chave do cofre, chave do carro) — só entra
    // com "pix" junto. As demais formas exigem a palavra pix/qrcode.
    casa: (t) => /\bchave\s+(pix|pra pagar)\b/.test(t) || /\bpix\b/.test(t) || /\bqr\s*code\b/.test(t) || /\bqrcode\b/.test(t),
    resposta: async ({ loja }) => {
      const p = await chavePix(loja)
      return p ? textoPix(p) : null
    },
  },
  {
    nome: 'entrega',
    // Cliente fala de entrega de muitos jeitos: "entrega", "entregam", "vocês
    // entregam em X", "frete", "motoboy", "logística", "rota", "que horas passa",
    // "quando chega". O radical "entreg" cobre entrega/entregam/entregar/entregue.
    // Deliberadamente FORA: "endereço" (é endereço da loja, não entrega) e "horário"
    // sozinho ("que horas abrem" é horário da loja), que só entram com a palavra
    // entrega junto.
    casa: (t) =>
      /\bentreg/.test(t) ||                                // entrega, entregam, entregar, entregue…
      /\bfrete/.test(t) || /\bmotoboy/.test(t) || /\blogistica/.test(t) ||
      /\brotas?\b/.test(t) ||
      /\bque\s+horas\s+(passa|passam|chega|chegam|vai|vao|leva|levam)\b/.test(t) ||
      /\bquando\s+(passa|passam|chega|chegam|vai|vao|leva|levam)\b/.test(t) ||
      /\b(vcs|voces|voce)\s+(passa|passam|chega|chegam|leva|levam|vai|vao)\s+(aqui|ai|ate|em|no|na|hoje)\b/.test(t) ||
      // "vocês vão passar hoje?", "vocês vão entregar amanhã?": o verbo auxiliar
      // (vão/vai/vamos) vinha entre o sujeito e o verbo e derrubava a regra.
      /\b(vcs|voces|voce|loja)\s+(vai|vao|vamos)\s+(passar|entregar|levar|mandar|buscar|pegar|buscar)\b/.test(t) ||
      // "meu pedido chega hoje?", "a encomenda sai hoje?" — quem chega é o pedido,
      // não a loja: sem o sujeito a frase não casava com nada.
      /\b(pedido|encomenda|sedex|compra|mercadoria)\s+(chega|chegam|vai|vao|sai|saiu|ta saindo|esta saindo)\b/.test(t) ||
      /\bpassa(r|m)?\s+(aqui|em casa|no endereco)\b/.test(t) ||
      /\bleva(r|m)?\s+(ate|aqui|ai|em casa)\b/.test(t),
    resposta: async ({ loja }) => entregasDaLoja(loja),
  },
  {
    nome: 'horario',
    // Horário da LOJA. Vem DEPOIS de entrega: "que horas passa/chega" é entrega e já
    // foi respondido pela regra de cima. Aqui entra o resto: "que horas", "horário",
    // "funciona", "abre/fecha", "está aberto".
    casa: (t) =>
      /\bque\s+horas\b/.test(t) ||
      /\bhorario(s)?\b/.test(t) ||
      /\b(funciona|funcionam|funcionamento|expediente)\b/.test(t) ||
      // "aberto agora?", "está aberto?": a palavra sozinha já é o assunto (a loja
      // não fala de "caixa aberto" com cliente).
      /\b(aberto|aberta|abertos|abertas|fechado|fechada)\b/.test(t) ||
      // "abre no domingo?", "domingo abre?", "atendem hoje?", "abrem as 8?": verbo da
      // loja junto de dia ou hora, em qualquer ordem. Antes só casava "abre hoje".
      new RegExp(
        `\\b(abre|abrem|fecha|fecham|funciona|funcionam|atende|atendem|atendendo|trabalha|trabalham)\\b`
        + `(\\s+(no|na|nesse|neste|de|em|a|as|ate|pra|para))?\\s+`
        + `(hoje|amanha|agora|cedo|tarde|manha|sabado|domingo|segunda|terca|quarta|quinta|sexta|feriado|fim de semana|\\d{1,2}\\s*h?)`
        + `|\\b(hoje|amanha|sabado|domingo|segunda|terca|quarta|quinta|sexta|feriado|fim de semana)\\s+`
        + `(abre|abrem|fecha|fecham|funciona|funcionam|atende|atendem)`,
      ).test(t) ||
      // "tão atendendo?", "tá atendendo?": a mesma forma de "tá aberto". O texto é
      // normalizado sem acento, então "tão" aqui só casa escrito "tao".
      /\b(esta|estao|ta|tao)\s+(aberto|aberta|abertos|abertas|atendendo|funcionando)\b/.test(t) ||
      // "posso ir hoje?", "consigo retirar amanhã?", "retirada na loja hoje?": é
      // pergunta de horário com outras palavras.
      /\b(posso|consigo|da pra|da para|tem como)\s+(eu|a gente|nos|voces|vcs)?\s*(ir|passar|retirar|buscar|pegar|levar)\b[^?]{0,40}\b(hoje|amanha|agora|sabado|domingo|na loja)\b/.test(t) ||
      /\b(retirada|retirar|buscar|pegar)\b[^?]{0,30}\b(hoje|amanha|agora|sabado|domingo|na loja)\b/.test(t) ||
      /\b(vcs|voces|voce|loja)\s+(abre|abrem|fecha|fecham)\b/.test(t) ||
      /\b(loja|vcs|voces|voce)\s+(aberto|aberta|abertos|abertas|fechado|fechada)\b/.test(t),
    resposta: async ({ loja }) => horarioDaLoja(loja),
  },
]

// Nome da regra que atende esse texto, ou null para silêncio. Exportada pro teste.
export function regraPara(texto) {
  const t = normaliza(texto)
  if (!t) return null
  return REGRAS.find((r) => r.casa(t)) ?? null
}
