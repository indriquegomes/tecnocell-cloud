import { NextResponse, after } from 'next/server'
import crypto from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { nomeDaChave } from '@/lib/pix-chaves'
import { diaSP } from '@/lib/utils'

// ============================================================================
// Webhook do bot de comprovantes Pix — roda na Vercel (sem depender de PC ligado).
// Porta TODA a lógica do ciclo do PC (scratchpad/ciclo-comprovantes.cjs):
//  - 2 LOJAS na mesma route via ?loja=petropolis|teresopolis (cada bot tem seu webhook)
//  - lê SÓ imagem/pdf/LINK (ignora texto, exceto comandos /abrir /fechar)
//  - extrai com Sonnet (valor+cliente+destinatário+CNPJ+ID) + 2ª leitura focada (valor/ID)
//  - data pelo ID E2E cruzada com quando chegou no Telegram (resolveData)
//  - "sem destinatário" = incompleto (não soma) · dedup por transacao_id (avisa 1x)
//  - agrupa por CNPJ/nome (union-find) e escreve na ABA da loja (cria se faltar)
//  - /abrir /fechar = "caixa do Pix" (o TOTAL do fechamento vem do BANCO, exato)
// O número do caixa nunca depende da planilha ao vivo — /fechar recalcula do banco.
// ============================================================================
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

type Loja = { slug: string; token: string; grupo: number; aba: string }
function lojaDe(slug: string): Loja | null {
  if (slug === 'petropolis')
    return { slug, token: process.env.TELEGRAM_TOKEN_PETROPOLIS || '', grupo: Number(process.env.TELEGRAM_GRUPO_PETROPOLIS || '0'), aba: 'Petrópolis' }
  if (slug === 'teresopolis')
    return { slug, token: process.env.TELEGRAM_TOKEN_TERESOPOLIS || '', grupo: Number(process.env.TELEGRAM_GRUPO_TERESOPOLIS || '0'), aba: 'Teresópolis' }
  return null
}
const SHEET_ID = process.env.COMPROVANTES_SHEET_ID || ''
// os 2 grupos — pra detectar o MESMO Pix postado nas DUAS lojas (contaria em dobro)
const GRUPOS = [Number(process.env.TELEGRAM_GRUPO_PETROPOLIS || 0), Number(process.env.TELEGRAM_GRUPO_TERESOPOLIS || 0)].filter(Boolean)

function sb() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
}
// Modelo da LEITURA do comprovante no Gemini (trocável por env GEMINI_MODELO sem deploy).
const GEMINI_MODELO = process.env.GEMINI_MODELO || 'gemini-3.8-flash'
// Quantos comprovantes atrasados o bot lê a CADA mensagem nova (além do recém-chegado).
// Era 1 (calibrado p/ Sonnet, lento) → deixava fila "não lida" acumular em rajada. Com
// Haiku (rápido) cabem vários nos 60s. Regulável por env COMPROVANTE_DRENA sem deploy.
const DRENA_POR_MSG = Number(process.env.COMPROVANTE_DRENA || 2)

// ---------- helpers de valor/data ----------
const money = (v: number | null) => Number(v || 0).toFixed(2).replace('.', ',')

// data do Pix EMBUTIDA no ID E2E (E + ISPB8 + AAAAMMDD + HHMM + random) — 100% confiável
function dataDoId(id: string | null): string | null {
  const m = String(id || '').match(/^E(\d{8})(\d{8})(\d{4})/)
  if (!m) return null
  const d = m[2], y = +d.slice(0, 4), mo = +d.slice(4, 6), da = +d.slice(6, 8)
  if (y < 2020 || y > 2035 || mo < 1 || mo > 12 || da < 1 || da > 31) return null
  return d.slice(0, 4) + '-' + d.slice(4, 6) + '-' + d.slice(6, 8)
}
const diaDiff = (a: string | null, b: string | null) => (!a || !b ? 999 : Math.abs((+new Date(a + 'T12:00:00') - +new Date(b + 'T12:00:00')) / 86400000))
function resolveData(dataID: string | null, dataOCR: string | null, recebido: string | null): string | null {
  // `recebido` pode chegar como timestamp completo (ISO) ou já como dia.
  // Timestamp → dia de São Paulo (diaSP): `.slice(0,10)` pegava o dia em UTC e,
  // depois das 21h, jogava o comprovante para o dia seguinte. Já no formato
  // AAAA-MM-DD, fica como está (diaSP de data-só também cairia pro dia anterior).
  const rec = recebido ? (/^\d{4}-\d{2}-\d{2}$/.test(recebido) ? recebido.slice(0, 10) : diaSP(recebido)) : null
  const cands = [dataID, dataOCR].filter(Boolean) as string[]
  if (!cands.length) return rec
  let best = cands[0]
  if (rec) for (const d of cands) if (diaDiff(d, rec) < diaDiff(best, rec)) best = d
  if (rec) { const b = best.split('-'), r = rec.split('-'); if (b[1] === r[1] && b[2] === r[2] && b[0] !== r[0]) return rec }
  return best
}
function parseValor(t: unknown): number | null {
  if (t == null) return null
  let s = String(t).replace(/r\$/i, '').replace(/[^\d.,]/g, '').trim()
  if (s.includes(',') && s.includes('.')) s = s.replace(/\./g, '').replace(',', '.')
  else if (s.includes(',')) s = s.replace(',', '.')
  const v = parseFloat(s)
  return isNaN(v) ? null : v
}

// ---------- agrupamento por destinatário (union-find: nome + CNPJ + nome-prefixo) ----------
type Comp = { id?: string; telegram_message_id?: number; destinatario: string | null; pagador: string | null; cliente_sistema?: string | null; valor: number | null; data_pix: string | null; status: string | null; formato?: string | null; arquivo_file_id?: string | null; arquivo_url?: string | null; transacao_id?: string | null; recebido_em?: string | null; extraido_raw?: Record<string, unknown> | null }
const docDe = (c: Comp) => { const d = String((c.extraido_raw as { destinatario_doc?: string } | null)?.destinatario_doc || '').replace(/\D/g, ''); return d.length === 14 ? d : '' }
const normNome = (s: string | null) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim()
function agrupaPorDestino(cs: Comp[]) {
  const list = cs || [], N = list.length
  const parent = list.map((_, i) => i)
  const find = (x: number) => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x] } return x }
  const uni = (a: number, b: number) => { const ra = find(a), rb = find(b); if (ra !== rb) parent[ra] = rb }
  const nn = list.map((c) => normNome(c.destinatario || '')), doc = list.map((c) => docDe(c))
  const porNome: Record<string, number> = {}, porDoc: Record<string, number> = {}
  list.forEach((_, i) => { if (nn[i]) { if (porNome[nn[i]] != null) uni(i, porNome[nn[i]]); else porNome[nn[i]] = i } })
  list.forEach((_, i) => { if (doc[i]) { if (porDoc[doc[i]] != null) uni(i, porDoc[doc[i]]); else porDoc[doc[i]] = i } })
  for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) { const a = nn[i], b = nn[j]; if (a.length >= 10 && b.length >= 10 && (a.startsWith(b) || b.startsWith(a))) uni(i, j) }
  const buckets: Record<number, Comp[]> = {}
  list.forEach((c, i) => { const r = find(i); (buckets[r] = buckets[r] || []).push(c) })
  const g: Record<string, { nome: string; itens: Comp[] }> = {}
  for (const r of Object.keys(buckets)) {
    const it = buckets[+r]
    const cont: Record<string, number> = {}; let best = '', bestSc = -1
    for (const c of it) { const nome = (c.destinatario || '').trim(); if (!nome) continue; cont[nome] = (cont[nome] || 0) + 1; const sc = cont[nome] * 1000 + nome.length; if (sc > bestSc) { bestSc = sc; best = nome } }
    g[(normNome(best) || 'SEM DESTINATARIO') + '#' + r] = { nome: best || 'SEM DESTINATÁRIO', itens: it }
  }
  return g
}
const fmtDataBR = (d: string | null) => { if (!d) return ''; const p = String(d).slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : String(d) }
// Nome do grupo na planilha/mensagem: nome fantasia da chave (H2O, Tecnocell Petrópolis, ADL,
// INOVA, ZL, Isabela Ponciano, PLANETA). Só EXIBIÇÃO — não mexe em valor.
const nomeGrupo = (g: { nome: string; itens: Comp[] }) => nomeDaChave(g.nome, g.itens.map((c) => docDe(c)).find(Boolean) || null)

// ---------- Telegram ----------
// fetch COM TIMEOUT. Sem isso, uma chamada travada (Google Sheets/Telegram — acontece)
// congela a função até os 60s do Vercel e a leitura do comprovante NUNCA roda (fica
// "não lido", tentativas=0). Com timeout, a chamada travada morre rápido e segue o fluxo.
const fetchT = (url: string, opts: RequestInit = {}, ms = 12000) => fetch(url, { ...opts, signal: AbortSignal.timeout(ms) })
async function tgSend(token: string, chatId: number, text: string, replyTo?: number) {
  await fetchT(`https://api.telegram.org/bot${token}/sendMessage?chat_id=${chatId}${replyTo ? '&reply_to_message_id=' + replyTo : ''}&text=${encodeURIComponent(text)}`).catch(() => {})
}
async function tgPost(token: string, method: string, body: unknown) {
  try { return await (await fetchT(`https://api.telegram.org/bot${token}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json() }
  catch { return null }
}
const urlDe = (t: string) => { const m = (t || '').match(/https?:\/\/\S+/); return m ? m[0] : null }
function tipo(m: any): { f: 'foto' | 'pdf'; fid: string } | { f: 'link'; url: string } | null {
  if (m.photo && m.photo.length) return { f: 'foto', fid: m.photo[m.photo.length - 1].file_id }
  if (m.document && (/pdf/i.test(m.document.mime_type || '') || /\.pdf$/i.test(m.document.file_name || ''))) return { f: 'pdf', fid: m.document.file_id }
  if (m.document && /^image\//i.test(m.document.mime_type || '')) return { f: 'foto', fid: m.document.file_id }
  if (m.text && urlDe(m.text)) return { f: 'link', url: urlDe(m.text)! }
  return null
}
// tipo de imagem pelos MAGIC BYTES (a extensão do Telegram às vezes mente → API dava 400)
function mediaBytes(buf: Buffer): 'image/png' | 'image/gif' | 'image/webp' | 'image/jpeg' {
  if (buf[0] === 0x89 && buf[1] === 0x50) return 'image/png'
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) return 'image/gif'
  if (buf[0] === 0x52 && buf[1] === 0x49 && buf[8] === 0x57 && buf[9] === 0x45) return 'image/webp'
  return 'image/jpeg'
}
// ---------- Gemini: leitura de imagem (mais barato que Claude) ----------
type GPart = { inline?: { mime: string; b64: string }; text?: string }
async function geminiLe(parts: GPart[], maxTokens: number): Promise<string> {
  const key = process.env.GEMINI_API_KEY
  if (!key) throw new Error('GEMINI_API_KEY não configurada')
  let ultimo = ''
  for (let tent = 0; tent < 3; tent++) {
    const r = await fetchT(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODELO}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: parts.map((p) => p.inline
          ? { inline_data: { mime_type: p.inline.mime, data: p.inline.b64 } }
          : { text: p.text }) }],
        generationConfig: { maxOutputTokens: maxTokens, thinkingConfig: { thinkingLevel: 'low' } },
      }),
    }, 30000)
    if (r.ok) {
      const j = await r.json()
      return (j.candidates?.[0]?.content?.parts || []).map((p: { text?: string }) => p.text || '').join('')
    }
    ultimo = 'gemini ' + r.status + ': ' + (await r.text().catch(() => '')).slice(0, 200)
    // 503/429/5xx = sobrecarga ou limite (transitório) → espera um pouco e tenta de novo.
    // Sem isso, um pico de demanda de 1-2 min queimava as tentativas e o comprovante ia
    // pra 'ilegivel' (ficava sem valor e só resolvia no /corrigir manual).
    if (r.status !== 429 && r.status !== 503 && r.status !== 408 && r.status < 500) break
    await new Promise((res) => setTimeout(res, 1200 * (tent + 1)))
  }
  throw new Error(ultimo || 'gemini falhou')
}
// 2ª OPINIÃO independente (DeepSeek Vision) — cruza o VALOR lido pelo Gemini.
// Barato e rápido; só roda pra IMAGEM (não PDF/link). Best-effort: se falhar,
// o valor do Gemini continua valendo.
const DEEPSEEK_MODELO = process.env.DEEPSEEK_MODELO || 'deepseek-v4-flash-vision-exp'
async function deepseekLe(parte: GPart, prompt: string): Promise<string | null> {
  const key = process.env.DEEPSEEK_API_KEY
  if (!key || !parte.inline || !parte.inline.mime.startsWith('image/')) return null
  try {
    const r = await fetchT('https://api.deepseek.com/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key },
      body: JSON.stringify({
        model: DEEPSEEK_MODELO,
        messages: [{ role: 'user', content: [
          { type: 'text', text: prompt },
          { type: 'image_url', image_url: { url: `data:${parte.inline.mime};base64,${parte.inline.b64}` } },
        ] }],
        // A 2ª opinião só precisa de um JSON curto, então o teto é baixo — mas sem
        // desligar o raciocínio interno o modelo gasta o teto inteiro pensando e
        // devolve VAZIO (medido em 29/11/2026: 80, 300, 900 e 2500 tokens davam
        // content vazio). Com `thinking: disabled`: 1,3s, 2 tokens, resposta certa.
        thinking: { type: 'disabled' },
        max_tokens: 200,
      }),
    }, 30000)
    if (!r.ok) return null
    const j = await r.json()
    return ((j.choices?.[0]?.message?.content) || '').trim() || null
  } catch { return null }
}
async function tgFileBloco(token: string, fid: string, ehPdf: boolean): Promise<GPart | null> {
  const gf = await (await fetchT(`https://api.telegram.org/bot${token}/getFile?file_id=${fid}`)).json()
  if (!gf.ok) return null
  const buf = Buffer.from(await (await fetchT(`https://api.telegram.org/file/bot${token}/${gf.result.file_path}`)).arrayBuffer())
  const b64 = buf.toString('base64')
  return ehPdf
    ? { inline: { mime: 'application/pdf', b64 } }
    : { inline: { mime: mediaBytes(buf), b64 } }
}
function stripHtml(s: string) { return s.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 7000) }
async function blocoDeLink(url: string): Promise<GPart | null> {
  try {
    const r = await fetchT(url, { redirect: 'follow', headers: { 'user-agent': 'Mozilla/5.0' } })
    const ct = (r.headers.get('content-type') || '').toLowerCase()
    if (ct.includes('text/html') || ct.includes('application/json')) { const t = stripHtml(await r.text()); return t.length > 20 ? { text: 'Conteúdo da página do comprovante (via link):\n' + t } : null }
    const buf = Buffer.from(await r.arrayBuffer())
    if (buf[0] === 0x25 && buf[1] === 0x50) return { inline: { mime: 'application/pdf', b64: buf.toString('base64') } }
    if (buf[0] === 0x89 || buf[0] === 0x47 || buf[0] === 0x52 || buf[0] === 0xFF) return { inline: { mime: mediaBytes(buf), b64: buf.toString('base64') } }
    const t = stripHtml(buf.toString('utf8')); return t.length > 20 ? { text: 'Conteúdo da página do comprovante (via link):\n' + t } : null
  } catch { return null }
}

const PROMPT = `Comprovante de PIX brasileiro. Leia com ATENÇÃO ao VALOR (cada dígito) e NÃO INVERTA quem pagou e quem recebeu:
- "cliente" = quem ENVIOU / PAGOU (rótulos no comprovante: De / Origem / Pagador / Remetente / Debitado de / Conta de origem). É de quem SAIU o dinheiro.
- "destinatario" = quem RECEBEU (rótulos: Para / Destino / Recebedor / Favorecido / Beneficiário / Creditado para). É para quem o dinheiro FOI. "destinatario_doc" = CPF/CNPJ DESSE recebedor.
Responda APENAS JSON: {"eh_comprovante": <true; false se NÃO for comprovante de Pix (conversa, foto aleatória)>, "valor": <número em reais, ex 259.00>, "data": "<AAAA-MM-DD>", "cliente": "<quem ENVIOU>", "destinatario": "<quem RECEBEU>", "destinatario_doc": "<CPF/CNPJ do recebedor, só dígitos>", "transacao_id": "<ID da transação / E2E, copie EXATO>"}. Campo ausente = null.`

// Registra uma FALHA de leitura. Depois de 3 tentativas marca 'ilegivel' pra o
// comprovante SAIR da fila (extraiPendentes ignora 'ilegivel'). Antes, um que nunca
// lia ficava eterno em 'recebido' e, sendo o mais antigo, TRAVAVA a fila — os novos
// nunca eram lidos. Aparece na planilha como "⚠️ não consegui ler".
async function marcaFalha(c: Comp, motivo: string) {
  const raw = (c.extraido_raw as Record<string, unknown> | null) || {}
  const t = (Number(raw.tentativas) || 0) + 1
  await sb().from('comprovantes_pix').update({
    extraido_raw: { ...raw, tentativas: t, ultima_falha: motivo },
    status: t >= 3 ? 'ilegivel' : 'recebido',
  }).eq('id', c.id)
}

// A IA às vezes emite o JSON e DEPOIS continua ("Wait, let me re-read...") ou manda um
// 2º bloco — aí dar JSON.parse no texto todo quebra (json-fail) e o comprovante TRAVA em
// 'recebido'. Pega o PRIMEIRO objeto {...} balanceado (respeitando strings) e ignora o resto.
function primeiroJson(txt: string): any | null {
  const s = txt.indexOf('{')
  if (s < 0) return null
  let depth = 0, inStr = false, esc = false
  for (let i = s; i < txt.length; i++) {
    const ch = txt[i]
    if (inStr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inStr = false }
    else if (ch === '"') inStr = true
    else if (ch === '{') depth++
    else if (ch === '}') { if (--depth === 0) { try { return JSON.parse(txt.slice(s, i + 1)) } catch { return null } } }
  }
  return null
}

// O ID da transação (E2E) NÃO tem espaços — mas a IA às vezes o lê com espaço, hífen-suave
// ou caractere invisível (zero-width) em posições ALEATÓRIAS. Aí o MESMO Pix reenviado gera
// IDs "diferentes", o dedup (que compara o ID exato) não agrupa e conta em dobro sem avisar.
// Limpar pra só letras/números resolve — e conserta a data embutida (dataDoId depende da posição).
function limpaId(id: unknown): string | null { const s = String(id ?? '').replace(/[^A-Za-z0-9]/g, ''); return s || null }

// 3ª leitura focada SÓ no valor — desempate quando as 2 primeiras discordam.
async function leValorFocado(parte: GPart): Promise<number | null> {
  try {
    const txt = await geminiLe([parte, { text: 'Leia com atenção MÁXIMA só o VALOR em reais deste comprovante Pix. Responda só JSON: {"valor":<número>}' }], 60)
    const jj = primeiroJson(txt) || {}
    return parseValor(jj.valor)
  } catch { return null }
}

// Responde no grupo, logo abaixo do comprovante, o que a IA entendeu — pedido do
// dono: "separando valor, nome, entre outras coisas". Best-effort (nunca trava).
function respondeLeitura(loja: Loja, c: Comp, status: string, j: any, dataFinal: string | null) {
  if (!c.telegram_message_id) return
  let txt: string | null = null
  if (status === 'nao_comprovante') txt = 'ℹ️ Não parece comprovante de Pix.'
  else if (status === 'incompleto') txt = '⚠️ Li o Pix, mas não achei quem RECEBEU (destinatário).'
  else if (status === 'data_divergente') txt = '⚠️ Data do Pix parece diferente de hoje — confere.'
  else if (status === 'extraido') {
    const linhas = ['✅ Pix lido:']
    if (j.valor != null) linhas.push('💰 R$ ' + money(j.valor))
    if (j.cliente) linhas.push('👤 De: ' + j.cliente)
    if (j.destinatario) linhas.push('🏢 Para: ' + j.destinatario)
    if (dataFinal) linhas.push('📅 ' + fmtDataBR(dataFinal))
    if (j.transacao_id) linhas.push('🔑 ' + j.transacao_id)
    if (j.valor_incerto) linhas.push('⚠️ Valor incerto — confere na mão')
    txt = linhas.join('\n')
  }
  if (txt) tgSend(loja.token, loja.grupo, txt, c.telegram_message_id)
}

// extrai UM comprovante (2 leituras + desempate no valor). Atualiza a linha no banco.
async function extraiUm(loja: Loja, c: Comp) {
  let parte: GPart | null = null
  if (c.formato === 'link') { if (!c.arquivo_url) return marcaFalha(c, 'sem-url'); parte = await blocoDeLink(c.arquivo_url) }
  else if (c.arquivo_file_id) parte = await tgFileBloco(loja.token, c.arquivo_file_id, c.formato === 'pdf')
  if (!parte) return marcaFalha(c, 'sem-conteudo')
  let txt
  try { txt = await geminiLe([parte, { text: PROMPT }], 1024) }
  catch (e) { return marcaFalha(c, 'api: ' + String((e as Error)?.message || e).slice(0, 120)) }
  const j: any = primeiroJson(txt)
  if (!j) return marcaFalha(c, 'json-fail :: ' + (txt || '').replace(/\s+/g, ' ').slice(0, 600))
  j.transacao_id = limpaId(j.transacao_id)
  const supa = sb()
  if (j.eh_comprovante === false) { await supa.from('comprovantes_pix').update({ status: 'nao_comprovante', extraido_raw: j }).eq('id', c.id); respondeLeitura(loja, c, 'nao_comprovante', j, null); return }
  // 2ª leitura focada nos 2 campos que mais erram
  try {
    const jj = primeiroJson(await geminiLe([parte, { text: 'Leia com atenção MÁXIMA só isto deste comprovante Pix. JSON: {"valor":<número>,"transacao_id":"<ID da transação/E2E, EXATO caractere por caractere>"}' }], 120)) || {}
    jj.transacao_id = limpaId(jj.transacao_id)
    const v2 = parseValor(jj.valor)
    if (v2 != null && j.valor == null) j.valor = v2
    else if (v2 != null && j.valor != null && Math.abs(v2 - Number(j.valor)) > 0.01) {
      // as 2 leituras discordam no valor → 3ª leitura desempata (best-of-3)
      const v3 = await leValorFocado(parte)
      if (v3 != null && Math.abs(v3 - v2) < 0.01) j.valor = v2                         // 2 de 3 = leitura 2
      else if (v3 != null && Math.abs(v3 - Number(j.valor)) < 0.01) { /* 2 de 3 = leitura 1, mantém */ }
      else { j.valor_incerto = true; j.valor_leitura2 = v2; if (v3 != null) j.valor_leitura3 = v3 } // 3 valores diferentes → marca incerto
    }
    if (jj.transacao_id && dataDoId(jj.transacao_id) && !dataDoId(j.transacao_id)) j.transacao_id = jj.transacao_id
  } catch { /* leitura 2 é best-effort */ }
  // 2ª opinião (DeepSeek Vision) no VALOR — cruza com o Gemini. Discordou → marca
  // incerto (não grava errado); Gemini sem valor → usa o do DeepSeek.
  try {
    const txtDs = await deepseekLe(parte, 'Leia com atenção MÁXIMA só o VALOR em reais deste comprovante Pix. Responda só o número (ex: 259.00).')
    const vDs = parseValor(txtDs)
    if (vDs != null) {
      if (j.valor == null) j.valor = vDs
      else if (Math.abs(vDs - Number(j.valor)) > 0.01) { j.valor_incerto = true; j.valor_deepseek = vDs }
    }
  } catch { /* best-effort */ }
  const semDest = !j.destinatario || !String(j.destinatario).trim()
  const rec = c.recebido_em ? diaSP(String(c.recebido_em)) : null
  const dataFinal = resolveData(dataDoId(j.transacao_id), j.data, rec)
  const status = semDest ? 'incompleto' : (dataFinal && rec && diaDiff(dataFinal, rec) > 2 ? 'data_divergente' : 'extraido')
  await supa.from('comprovantes_pix').update({ valor: j.valor, data_pix: dataFinal, pagador: j.cliente || null, destinatario: j.destinatario || null, transacao_id: j.transacao_id || null, status, extraido_raw: j }).eq('id', c.id)
  respondeLeitura(loja, c, status, j, dataFinal)
}

// processa os pendentes (o recém-chegado + até `limite` outros que faltaram) — drena buracos
async function extraiPendentes(loja: Loja, limite = 8) {
  const { data } = await sb().from('comprovantes_pix').select('*')
    .in('formato', ['foto', 'pdf', 'link']).eq('telegram_chat_id', loja.grupo)
    .eq('status', 'recebido')
    .order('recebido_em').limit(limite)
  for (const c of (data || []) as Comp[]) { try { await extraiUm(loja, c) } catch { /* segue */ } }
}

// DEDUP por transacao_id: 1º (menor message_id) vale, resto = duplicado. Avisa 1x por transação.
//
// A LEITURA TEM QUE SER PAGINADA. O PostgREST corta toda consulta sem range em 1000
// linhas e devolve as MAIS ANTIGAS. Enquanto a tabela tinha menos de 1000 linhas o
// dedup via tudo; depois de meados de outubro ele só enxergava setembro e os
// duplicados passaram batido, sem aviso no grupo (achado em 19/11). Por isso a
// janela recente é lida com .range() até esgotar.
// PostgREST corta em 1000 e devolve as MAIS ANTIGAS: leitura de tabela que cresce
// sem .range() fica cega pro que chegou hoje. Pagina até esgotar.
async function paginar<T>(make: (from: number, to: number) => PromiseLike<{ data: T[] | null }>): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; from < 100000; from += 1000) {
    const { data } = await make(from, from + 999)
    if (!data || data.length === 0) break
    out.push(...data)
    if (data.length < 1000) break
  }
  return out
}

// Janela RECENTE do dedup (2 dias): cópia antiga não é retrabalhada — o que já foi
// pago e enviado fica como está; o que interessa é pegar o duplicado de hoje.
async function comprovantesRecentes(loja: Loja, dias = 2): Promise<Comp[]> {
  const desde = new Date(Date.now() - dias * 86400000).toISOString()
  return paginar<Comp>((from, to) => sb().from('comprovantes_pix')
    .select('id, telegram_message_id, transacao_id, data_pix, status, valor, pagador, destinatario, extraido_raw, recebido_em')
    .eq('telegram_chat_id', loja.grupo)
    .gte('recebido_em', desde)
    .order('recebido_em', { ascending: false })
    .range(from, from + 999))
}

async function deduplica(loja: Loja) {
  const supa = sb()
  const cs = await comprovantesRecentes(loja)
  const grupos: Record<string, Comp[]> = {}
  // 'apagado' fica FORA do dedup: foi excluído no grupo (espelho) e não pode ser
  // ressuscitado nem virar o "original" que marca um vivo como duplicado.
  for (const c of (cs || []) as Comp[]) { if (!c.transacao_id || c.status === 'apagado') continue; (grupos[c.transacao_id] = grupos[c.transacao_id] || []).push(c) }
  for (const id in grupos) {
    const arr = grupos[id].sort((a, b) => (a.telegram_message_id || 0) - (b.telegram_message_id || 0))
    for (let i = 0; i < arr.length; i++) {
      const c = arr[i]
      if ((c.extraido_raw as { forcado?: boolean } | null)?.forcado) continue // usuário forçou via /corrigir — não re-marca
      const semDest = !c.destinatario || !String(c.destinatario).trim()
      const rec = c.recebido_em ? diaSP(String(c.recebido_em)) : null
      const dataFinal = resolveData(dataDoId(c.transacao_id!), (c.extraido_raw as { data?: string } | null)?.data || null, rec)
      const deveria = i > 0 ? 'duplicado' : (semDest ? 'incompleto' : (dataFinal && rec && diaDiff(dataFinal, rec) > 2 ? 'data_divergente' : 'extraido'))
      if (c.status !== deveria || c.data_pix !== dataFinal) {
        const upd: Record<string, unknown> = { status: deveria, data_pix: dataFinal }
        if (i > 0) upd.extraido_raw = { ...((c.extraido_raw as object) || {}), dup_origem: arr[0].recebido_em || null }
        await supa.from('comprovantes_pix').update(upd).eq('id', c.id)
      }
    }
    if (arr.length > 1) {
      const jaAvisou = arr.some((c) => (c.extraido_raw as { dup_avisado?: boolean } | null)?.dup_avisado)
      if (!jaAvisou) {
        const orig = arr[0], ult = arr[arr.length - 1]
        // Aviso só quando ACABOU de acontecer: marcar a cópia antiga como duplicado
        // é definitivo, mas repisar no grupo um Pix de dias atrás só atrapalha.
        const recente = ult.recebido_em ? Date.now() - new Date(ult.recebido_em).getTime() < 24 * 3600 * 1000 : false
        if (recente) {
          const txt = '⚠️ COMPROVANTE JÁ ENVIADO (DUPLICADO NO CAIXA)\n'
            + (ult.pagador ? 'De: ' + ult.pagador + '\n' : '')
            + (ult.destinatario ? 'Para: ' + ult.destinatario + '\n' : '')
            + (ult.valor != null ? 'Valor: R$ ' + money(ult.valor) + '\n' : '')
            + 'Esse Pix (ID ' + id + ') já foi lançado. NÃO conta de novo e não vai no fechamento.'
          await tgSend(loja.token, loja.grupo, txt, ult.telegram_message_id)
        }
        await supa.from('comprovantes_pix').update({ extraido_raw: { ...((orig.extraido_raw as object) || {}), dup_avisado: true } }).eq('id', orig.id)
      }
    }
  }

  // CROSS-GROUP: o MESMO Pix (mesmo ID) postado nos DOIS grupos (lojas diferentes) —
  // contaria em dobro. O robô AVISA (não escolhe qual vale — pedido de João Vítor Maximiano França); as
  // atendentes conferem de qual loja é e apagam do grupo errado (a planilha é espelho).
  const outro = GRUPOS.find((g) => g !== loja.grupo)
  const txs = [...new Set((cs || []).filter((c) => (c as Comp).status !== 'apagado').map((c) => (c as Comp).transacao_id).filter(Boolean))] as string[]
  if (outro && txs.length) {
    for (let i = 0; i < txs.length; i += 100) {
      const noOutro = await paginar<{ transacao_id: string | null; valor: number | null; destinatario: string | null }>((from, to) => supa.from('comprovantes_pix')
        .select('transacao_id, valor, destinatario').eq('telegram_chat_id', outro)
        .neq('status', 'nao_comprovante').neq('status', 'apagado').in('transacao_id', txs.slice(i, i + 100))
        .range(from, from + 999))
      for (const o of (noOutro || []) as Comp[]) {
        const aqui = (cs || []).find((c) => (c as Comp).transacao_id === o.transacao_id) as Comp | undefined
        if (!aqui || (aqui.extraido_raw as { cross_avisado?: boolean } | null)?.cross_avisado) continue
        const txt = '⚠️ ESTE PIX ESTÁ NOS DOIS GRUPOS (Petrópolis e Teresópolis)\n'
          + (o.valor != null ? 'Valor: R$ ' + money(o.valor) + '\n' : '')
          + (o.destinatario ? 'Para: ' + o.destinatario + '\n' : '')
          + 'O mesmo Pix (ID ' + o.transacao_id + ') foi postado nos dois grupos. Vejam de qual LOJA é e apaguem do grupo errado — pra não contar em dobro.'
        await tgSend(loja.token, loja.grupo, txt)
        await supa.from('comprovantes_pix').update({ extraido_raw: { ...((aqui.extraido_raw as object) || {}), cross_avisado: true } }).eq('id', aqui.id)
      }
    }
  }
}

// ---------- Google Sheets via REST (JWT do service account) ----------
function b64url(buf: Buffer | string) { return Buffer.from(buf).toString('base64').replace(/=+$/g, '').replace(/\+/g, '-').replace(/\//g, '_') }
async function googleToken(): Promise<string> {
  const sa = JSON.parse(process.env.GOOGLE_SA_JSON || '{}')
  if (!sa.client_email || !sa.private_key) throw new Error('GOOGLE_SA_JSON ausente/incompleto')
  const now = Math.floor(Date.now() / 1000)
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const claim = b64url(JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/spreadsheets', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }))
  const input = `${header}.${claim}`
  const sig = crypto.createSign('RSA-SHA256').update(input).sign(sa.private_key)
  const jwt = `${input}.${b64url(sig)}`
  const r = await fetchT('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }) })
  const j = await r.json()
  if (!j.access_token) throw new Error('google token: ' + JSON.stringify(j).slice(0, 120))
  return j.access_token
}
const gh = (token: string) => ({ Authorization: 'Bearer ' + token })
// garante a ABA por nome (cria se faltar) → retorna sheetId
//
// 30/11/2026: a planilha era o único passo que falhava e o log só dizia
// "TypeError: Cannot read properties of undefined (reading '0')" — o `[0]` de
// `add.replies[0]`, porque TODA resposta de erro do Google (planilha apagada,
// service account sem acesso, ID errado) veio silenciosa: `fetch` não lança em 4xx/5xx.
// Agora o erro do Google aparece escrito no log, com o status e o começo do corpo.
const lerJsonGoogle = async (url: string, opts: RequestInit = {}, ms = 12000) => {
  const r = await fetchT(url, opts, ms)
  const corpo = await r.text()
  if (!r.ok) throw new Error(`Google Sheets ${r.status}: ${corpo.slice(0, 240)}`)
  try { return JSON.parse(corpo) } catch { throw new Error('Google Sheets devolveu resposta que não é JSON: ' + corpo.slice(0, 120)) }
}

async function garanteAba(token: string, aba: string): Promise<number> {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}?fields=sheets.properties(title,sheetId)`
  // Compara sem acento, sem espaço e sem caixa: o Google recusa criar aba com nome
  // equivalente, então "Petropolis" achado vale como "Petrópolis".
  const chave = (s: unknown) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, '').toLowerCase()
  const mesmaAba = (s: any) => chave(s?.properties?.title) === chave(aba)
  const meta = await lerJsonGoogle(url, { headers: gh(token) })
  const found = (meta.sheets || []).find(mesmaAba)
  if (found) return found.properties.sheetId

  // Não achou pelo nome exato (pode ser diferença de acento/maiúscula/espaço). O Google
  // compara nome de aba SEM diferenciar maiúscula e recusa criar uma "igual" — era o que
  // virava o TypeError mudo. Aqui: tenta criar e, se recusar, relê e casa de novo.
  try {
    const add = await lerJsonGoogle(`https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}:batchUpdate`, { method: 'POST', headers: { ...gh(token), 'content-type': 'application/json' }, body: JSON.stringify({ requests: [{ addSheet: { properties: { title: aba } } }] }) })
    const id = add.replies?.[0]?.addSheet?.properties?.sheetId
    if (id == null) throw new Error('Google não devolveu a aba criada "' + aba + '": ' + JSON.stringify(add).slice(0, 200))
    return id
  } catch (e) {
    const meta2 = await lerJsonGoogle(url, { headers: gh(token) })
    const achou = (meta2.sheets || []).find(mesmaAba)
    if (achou) return achou.properties.sheetId
    throw e
  }
}
async function periodoAberto(grupo: number) {
  const { data } = await sb().from('pix_periodos').select('*').eq('telegram_chat_id', grupo).is('fechado_em', null).order('aberto_em', { ascending: false }).limit(1)
  return data && data[0]
}
// ESPELHO: tira da planilha os comprovantes APAGADOS no grupo. O bot não vê exclusões,
// então uma CONTA logada (GramJS) LÊ o grupo e marca 'apagado' os que sumiram. Avalia SÓ os
// que estão no RANGE de mensagens que realmente li (msg_id >= menor lido) — os mais antigos
// que isso ficam de fora (não sei se estão vivos), evitando falso-positivo com IDs antigos.
// Assim pega apagado de QUALQUER data recente, não só do período aberto. Se não conseguir
// ler o grupo, NÃO apaga nada (trava de segurança pra não zerar a planilha por engano).
async function reconcilaApagados(loja: Loja) {
  const sess = process.env.TELEGRAM_SESSION, apiId = Number(process.env.TELEGRAM_API_ID || 0), apiHash = process.env.TELEGRAM_API_HASH
  if (!sess || !apiId || !apiHash) return
  try {
    const { TelegramClient } = await import('telegram')
    const { StringSession } = await import('telegram/sessions')
    const client = new TelegramClient(new StringSession(sess), apiId, apiHash, { connectionRetries: 3 })
    await client.connect()
    const vivos = new Set<number>()
    try { for await (const m of client.iterMessages(loja.grupo, { limit: 2000 })) vivos.add(m.id) } catch { /* segue */ }
    await client.disconnect().catch(() => {})
    if (vivos.size === 0) return
    const minVivo = Math.min(...vivos) // menor msg_id que REALMENTE li — abaixo disso não avalio (não sei se vive)
    const supa = sb()
    // TRAVA anti falso-positivo: só marca apagado se o casamento de msg_id com a conta logada
    // estiver CONFIÁVEL. Testa com o comprovante mais recente (que quase certo existe): se ele
    // NÃO aparece em vivos, o casamento está furado (migração de grupo / leitura parcial) →
    // aborta sem apagar nada. (Sem isso, uma leitura ruim marcou 67 comprovantes reais como
    // apagado e zerou o caixa — 28/07.)
    const { data: recente } = await supa.from('comprovantes_pix').select('telegram_message_id')
      .eq('telegram_chat_id', loja.grupo).lt('telegram_message_id', 700000000)
      .neq('status', 'apagado').neq('status', 'nao_comprovante')
      .order('telegram_message_id', { ascending: false }).limit(1)
    const refId = (recente || [])[0]?.telegram_message_id
    if (!refId || !vivos.has(refId)) { console.error('reconcila: casamento msg_id nao confiavel — abortado (nada apagado)'); return }
    const { data } = await supa.from('comprovantes_pix').select('id, telegram_message_id')
      .eq('telegram_chat_id', loja.grupo).gte('telegram_message_id', minVivo)
      .lt('telegram_message_id', 700000000).neq('status', 'nao_comprovante').neq('status', 'apagado')
    for (const c of (data || []) as { id: string; telegram_message_id: number }[]) {
      if (!vivos.has(c.telegram_message_id)) await supa.from('comprovantes_pix').update({ status: 'apagado' }).eq('id', c.id)
    }
  } catch (e) { console.error('reconcilaApagados:', e) }
}

async function escreveSheet(loja: Loja) {
  const token = await googleToken()
  const sheetId = await garanteAba(token, loja.aba)
  const per = await periodoAberto(loja.grupo)
  const cs = await paginar<Comp>((from, to) => {
    let q = sb().from('comprovantes_pix').select('*').eq('telegram_chat_id', loja.grupo).neq('status', 'nao_comprovante').neq('status', 'apagado')
    if (per) q = q.gte('recebido_em', per.aberto_em)
    return q.order('recebido_em').range(from, from + 999)
  })
  // apelidos: link pagador (Pix) → cliente (sistema)
  const { data: aliases } = await sb().from('pix_aliases').select('pagador_norm, cliente').eq('telegram_chat_id', loja.grupo)
  const alias = new Map((aliases || []).map((a: { pagador_norm: string; cliente: string }) => [a.pagador_norm, a.cliente]))
  const clienteDe = (c: Comp) => {
    const sis = (c.cliente_sistema || '').trim()
    if (sis) return sis
    const p = normNome(c.pagador || '')
    if (p && alias.has(p)) return alias.get(p)!
    return ''
  }

  const dups = cs.filter((c) => c.status === 'duplicado').length
  const incompletos = cs.filter((c) => c.status === 'incompleto' || c.status === 'ilegivel').length
  const validos = cs.length - dups - incompletos

  const groups = agrupaPorDestino(cs)
  const linhas: (string | number)[][] = [['Destinatário', 'Nome no Pix', 'Cliente comprador', 'Valor (R$)', 'Data', 'Observação']]
  const rowTypes: string[] = ['header']
  let geral = 0
  for (const k of Object.keys(groups).sort()) {
    const g = groups[k]; let soma = 0, nImg = 0
    for (const c of g.itens) {
      const v = Number(c.valor) || 0
      let obs = '', tp = 'dado'
      if (c.status === 'duplicado') {
        const erD = c.extraido_raw as { dup_origem?: string } | null
        const orig = erD?.dup_origem ? new Date(erD.dup_origem).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }) : ''
        obs = orig ? '🔁 duplicado — mesmo Pix do de ' + orig : '🔁 duplicado — não somado'
        tp = 'dup'
      }
      else if (c.status === 'incompleto') { obs = '❗ sem destinatário'; tp = 'incompleto' }
      else if (c.status === 'ilegivel') { obs = '⚠️ não consegui ler'; tp = 'incompleto' }
      else {
        soma += v; geral += v; nImg++
        const er = c.extraido_raw as { valor_incerto?: boolean } | null
        if (er?.valor_incerto) { obs = '⚠️ confere valor'; tp = 'alerta' }
        else if (c.status === 'data_divergente') { obs = '⚠️ data ≠ hoje'; tp = 'alerta' }
        else { obs = 'ok' }
      }
      linhas.push([nomeGrupo(g), c.pagador || '—', clienteDe(c), c.valor != null ? v : '', fmtDataBR(c.data_pix), obs]); rowTypes.push(tp)
    }
    linhas.push(['', 'TOTAL ' + nomeGrupo(g), '', soma, nImg + (nImg === 1 ? ' imagem' : ' imagens'), '']); rowTypes.push('subtotal')
    linhas.push(['', '', '', '', '', '']); rowTypes.push('blank')
  }
  const notas = [validos + ' comprovantes']
  if (dups) notas.push(dups + ' duplicado' + (dups > 1 ? 's' : ''))
  if (incompletos) notas.push(incompletos + ' incompleto' + (incompletos > 1 ? 's' : ''))
  linhas.push(['', 'TOTAL GERAL', '', geral, '', notas.join(' · ')]); rowTypes.push('total')

  const R = (t: string) => encodeURIComponent(`${t}!A1:Z2000`)
  const RA1 = (t: string) => encodeURIComponent(`${t}!A1`)
  await fetchT(`https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/${R(loja.aba)}:clear`, { method: 'POST', headers: gh(token) })
  await fetchT(`https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/${RA1(loja.aba)}?valueInputOption=RAW`, { method: 'PUT', headers: { ...gh(token), 'content-type': 'application/json' }, body: JSON.stringify({ values: linhas }) })

  // DESIGN (marca TecnoCell #1B6CA8)
  const AZUL = { red: 0.106, green: 0.424, blue: 0.659 }, BRANCO = { red: 1, green: 1, blue: 1 }
  const VERDE = { red: 0.15, green: 0.55, blue: 0.2 }, AMBAR = { red: 0.72, green: 0.45, blue: 0.05 }, CINZATX = { red: 0.55, green: 0.55, blue: 0.55 }
  const nRows = linhas.length, nCols = 6
  const rowFmt = (r: number, fmt: object, fields: string) => ({ repeatCell: { range: { sheetId, startRowIndex: r, endRowIndex: r + 1, startColumnIndex: 0, endColumnIndex: nCols }, cell: { userEnteredFormat: fmt }, fields } })
  const cellFmt = (r: number, c: number, fmt: object, fields: string) => ({ repeatCell: { range: { sheetId, startRowIndex: r, endRowIndex: r + 1, startColumnIndex: c, endColumnIndex: c + 1 }, cell: { userEnteredFormat: fmt }, fields } })
  const reqs: object[] = []
  reqs.push({ repeatCell: { range: { sheetId, startRowIndex: 0, endRowIndex: 2000, startColumnIndex: 0, endColumnIndex: 26 }, cell: {}, fields: 'userEnteredFormat' } })
  reqs.push({ repeatCell: { range: { sheetId, startRowIndex: 0, endRowIndex: nRows, startColumnIndex: 0, endColumnIndex: nCols }, cell: { userEnteredFormat: { textFormat: { fontSize: 10 }, verticalAlignment: 'MIDDLE' } }, fields: 'userEnteredFormat(textFormat,verticalAlignment)' } })
  reqs.push(rowFmt(0, { backgroundColor: AZUL, textFormat: { bold: true, foregroundColor: BRANCO, fontSize: 11 }, horizontalAlignment: 'CENTER' }, 'userEnteredFormat(backgroundColor,textFormat,horizontalAlignment)'))
  reqs.push({ updateSheetProperties: { properties: { sheetId, gridProperties: { frozenRowCount: 1 } }, fields: 'gridProperties.frozenRowCount' } })
  reqs.push({ repeatCell: { range: { sheetId, startRowIndex: 1, endRowIndex: nRows, startColumnIndex: 3, endColumnIndex: 4 }, cell: { userEnteredFormat: { numberFormat: { type: 'NUMBER', pattern: '"R$" #,##0.00' }, horizontalAlignment: 'RIGHT' } }, fields: 'userEnteredFormat(numberFormat,horizontalAlignment)' } })
  reqs.push({ repeatCell: { range: { sheetId, startRowIndex: 1, endRowIndex: nRows, startColumnIndex: 4, endColumnIndex: 5 }, cell: { userEnteredFormat: { horizontalAlignment: 'CENTER' } }, fields: 'userEnteredFormat.horizontalAlignment' } })
  rowTypes.forEach((t, i) => {
    if (i === 0) return
    if (t === 'subtotal') reqs.push(rowFmt(i, { textFormat: { bold: true } }, 'userEnteredFormat.textFormat'))
    else if (t === 'total') reqs.push(rowFmt(i, { backgroundColor: AZUL, textFormat: { bold: true, foregroundColor: BRANCO, fontSize: 11 } }, 'userEnteredFormat(backgroundColor,textFormat)'))
    else if (t === 'dado') reqs.push(cellFmt(i, 5, { textFormat: { foregroundColor: VERDE, bold: true } }, 'userEnteredFormat.textFormat'))
    else if (t === 'dup') reqs.push(cellFmt(i, 5, { textFormat: { foregroundColor: CINZATX, italic: true } }, 'userEnteredFormat.textFormat'))
    else if (t === 'incompleto') reqs.push(cellFmt(i, 5, { textFormat: { foregroundColor: AMBAR, italic: true } }, 'userEnteredFormat.textFormat'))
    else if (t === 'alerta') reqs.push(cellFmt(i, 5, { textFormat: { foregroundColor: AMBAR } }, 'userEnteredFormat.textFormat'))
  })
  const w = (c: number, px: number) => ({ updateDimensionProperties: { range: { sheetId, dimension: 'COLUMNS', startIndex: c, endIndex: c + 1 }, properties: { pixelSize: px }, fields: 'pixelSize' } })
  reqs.push(w(0, 270), w(1, 300), w(2, 160), w(3, 105), w(4, 90), w(5, 115))
  await fetchT(`https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}:batchUpdate`, { method: 'POST', headers: { ...gh(token), 'content-type': 'application/json' }, body: JSON.stringify({ requests: reqs }) }).catch(() => {})
  return { n: validos, soma: geral, dups }
}

// RELEITURA COMPLETA do período (todos os comprovantes entre /abrir e /fechar). Não cabe
// nos 60s → worker PAUSADO que relê ~40s por chamada e se AUTO-CHAMA (cursor vai na URL,
// sem precisar de migração) até acabar. Reaproveita extraiUm (mesma qualidade da leitura).
async function relerLista(loja: Loja): Promise<string[]> {
  const { data: ps } = await sb().from('pix_periodos').select('aberto_em, fechado_em').eq('telegram_chat_id', loja.grupo).order('aberto_em', { ascending: false }).limit(1)
  const p = (ps || [])[0]; if (!p) return []
  const ate = p.fechado_em || new Date().toISOString()
  const data = await paginar<{ id: string }>((from, to) => sb().from('comprovantes_pix').select('id')
    .eq('telegram_chat_id', loja.grupo).gte('recebido_em', p.aberto_em).lte('recebido_em', ate)
    .neq('status', 'nao_comprovante').neq('status', 'apagado').lt('telegram_message_id', 700000000)
    .order('telegram_message_id').range(from, from + 999))
  return (data || []).map((c) => c.id)
}
async function disparaReler(loja: Loja, cursor: number) {
  try { await fetchT(`${BASE}/api/telegram/comprovante?loja=${loja.slug}&job=reler&cursor=${cursor}`, { method: 'POST', headers: { 'x-telegram-bot-api-secret-token': process.env.TELEGRAM_WEBHOOK_SECRET || '' } }, 8000) } catch { /* segue */ }
}
async function processaReler(loja: Loja, cursor: number) {
  const ids = await relerLista(loja)
  let cur = cursor; const t0 = Date.now()
  while (cur < ids.length && Date.now() - t0 < 40000) {
    const { data: full } = await sb().from('comprovantes_pix').select('*').eq('id', ids[cur]).maybeSingle()
    if (full) { try { await extraiUm(loja, full as Comp) } catch { /* um ruim não trava o resto */ } }
    cur++
  }
  await deduplica(loja); await escreveSheet(loja)
  if (cur >= ids.length) await tgSend(loja.token, loja.grupo, '✅ Releitura completa — ' + ids.length + ' comprovantes do período relidos.')
  else await disparaReler(loja, cur) // continua na próxima chamada (fora dos 60s)
}

// ---------- /abrir e /fechar ----------
async function abrir(loja: Loja, quem: string | null) {
  const p = await periodoAberto(loja.grupo)
  if (p) { await tgSend(loja.token, loja.grupo, '⚠️ Já tem uma contagem ABERTA desde ' + new Date(p.aberto_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) + '. Use /fechar antes de abrir outra.'); return }
  await sb().from('pix_periodos').insert({ id: crypto.randomUUID(), telegram_chat_id: loja.grupo, aberto_em: new Date().toISOString(), aberto_por: quem || null })
  await tgSend(loja.token, loja.grupo, '✅ Contagem do Pix ABERTA' + (quem ? ' por ' + quem : '') + '. Pode mandar os comprovantes.')
}
// HISTÓRICO: cada /fechar copia o dia numa aba "Histórico YYYY-MM" (uma aba por mês),
// com a data/hora do fechamento no topo do bloco. Permite achar dias antigos / conferir erro.
async function gravaHistorico(loja: Loja, cs: Comp[], fechadoEm: string) {
  if (!cs.length) return
  try {
    const token = await googleToken()
    const d = new Date(fechadoEm)
    const aba = 'Histórico ' + loja.aba + ' ' + d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0')
    const sheetId = await garanteAba(token, aba)

    const { data: aliases } = await sb().from('pix_aliases').select('pagador_norm, cliente').eq('telegram_chat_id', loja.grupo)
    const alias = new Map((aliases || []).map((a: { pagador_norm: string; cliente: string }) => [a.pagador_norm, a.cliente]))
    const clienteDe = (c: Comp) => {
      const sis = (c.cliente_sistema || '').trim()
      if (sis) return sis
      const p = normNome(c.pagador || '')
      if (p && alias.has(p)) return alias.get(p)!
      return ''
    }

    const grupos = agrupaPorDestino(cs)
    const fechadoTxt = new Date(fechadoEm).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' })
    const linhas: (string | number)[][] = [['🔒 FECHADO EM ' + fechadoTxt, '', '', '', '', '']]
    linhas.push(['Destinatário', 'Nome no Pix', 'Cliente comprador', 'Valor (R$)', 'Data', 'Observação'])
    let total = 0
    for (const k of Object.keys(grupos).sort()) {
      const g = grupos[k]
      for (const c of g.itens) {
        const v = Number(c.valor) || 0
        total += v
        linhas.push([nomeGrupo(g), c.pagador || '—', clienteDe(c) || '—', v, fmtDataBR(c.data_pix), c.status === 'data_divergente' ? '⚠️ data ≠ hoje' : 'ok'])
      }
    }
    linhas.push(['', 'TOTAL DO FECHAMENTO', '', total, '', cs.length + ' comprovantes'])
    linhas.push(['', '', '', '', '', ''])

    const resp = await lerJsonGoogle(`https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/${encodeURIComponent(aba + '!A1')}:append?valueInputOption=RAW`, {
      method: 'POST', headers: { ...gh(token), 'content-type': 'application/json' }, body: JSON.stringify({ values: linhas }),
    })
    const startRow = Number(((resp.updates?.updatedRange as string) || '').match(/!A(\d+)/)?.[1] || '1') - 1

    // CORES das separações: barra azul no "FECHADO EM", cabeçalho cinza, total em negrito
    const AZUL = { red: 0.106, green: 0.424, blue: 0.659 }, BRANCO = { red: 1, green: 1, blue: 1 }, CINZA = { red: 0.93, green: 0.95, blue: 0.97 }
    const nCols = 6
    const rowFmt = (r: number, fmt: object, fields: string) => ({ repeatCell: { range: { sheetId, startRowIndex: r, endRowIndex: r + 1, startColumnIndex: 0, endColumnIndex: nCols }, cell: { userEnteredFormat: fmt }, fields } })
    const w = (c: number, px: number) => ({ updateDimensionProperties: { range: { sheetId, dimension: 'COLUMNS', startIndex: c, endIndex: c + 1 }, properties: { pixelSize: px }, fields: 'pixelSize' } })
    const reqs: object[] = [
      w(0, 270), w(1, 300), w(2, 160), w(3, 105), w(4, 90), w(5, 115),
      rowFmt(startRow, { backgroundColor: AZUL, textFormat: { bold: true, foregroundColor: BRANCO, fontSize: 11 } }, 'userEnteredFormat(backgroundColor,textFormat)'),
      rowFmt(startRow + 1, { backgroundColor: CINZA, textFormat: { bold: true } }, 'userEnteredFormat(backgroundColor,textFormat)'),
      rowFmt(startRow + linhas.length - 2, { textFormat: { bold: true } }, 'userEnteredFormat.textFormat'),
    ]
    await fetchT(`https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}:batchUpdate`, { method: 'POST', headers: { ...gh(token), 'content-type': 'application/json' }, body: JSON.stringify({ requests: reqs }) }).catch(() => {})
  } catch (e) { console.error('gravaHistorico:', e) }
}

// BACKFILL: reconstrói o Histórico COMPLETO (todos os comprovantes, agrupados por DIA de
// recebimento). Usado 1x pra importar o passado que não foi fechado com /fechar.
async function backfillHistorico(loja: Loja) {
  const token = await googleToken()
  const cs = await paginar<Comp>((from, to) => sb().from('comprovantes_pix').select('*')
    .eq('telegram_chat_id', loja.grupo).neq('status', 'nao_comprovante').neq('status', 'apagado').neq('status', 'duplicado')
    .order('recebido_em').range(from, from + 999))
  if (!cs.length) return

  const porDia = new Map<string, Comp[]>()
  for (const c of cs) {
    const dia = new Date(c.recebido_em || '').toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })
    const arr = porDia.get(dia) || []; arr.push(c); porDia.set(dia, arr)
  }

  const { data: aliases } = await sb().from('pix_aliases').select('pagador_norm, cliente').eq('telegram_chat_id', loja.grupo)
  const alias = new Map((aliases || []).map((a: { pagador_norm: string; cliente: string }) => [a.pagador_norm, a.cliente]))
  const clienteDe = (c: Comp) => {
    const sis = (c.cliente_sistema || '').trim()
    if (sis) return sis
    const p = normNome(c.pagador || '')
    if (p && alias.has(p)) return alias.get(p)!
    return ''
  }

  const d0 = new Date(cs[0].recebido_em || '')
  const aba = 'Histórico ' + loja.aba + ' ' + d0.getFullYear() + '-' + String(d0.getMonth() + 1).padStart(2, '0')
  const sheetId = await garanteAba(token, aba)

  const linhas: (string | number)[][] = []
  const dias = [...porDia.keys()].sort()
  for (const dia of dias) {
    const grupoDia = porDia.get(dia)!
    const grupos = agrupaPorDestino(grupoDia)
    linhas.push(['🔒 DIA ' + dia, '', '', '', '', ''])
    linhas.push(['Destinatário', 'Nome no Pix', 'Cliente comprador', 'Valor (R$)', 'Data', 'Observação'])
    let total = 0
    for (const k of Object.keys(grupos).sort()) {
      const g = grupos[k]
      for (const c of g.itens) {
        const v = Number(c.valor) || 0
        total += v
        linhas.push([nomeGrupo(g), c.pagador || '—', clienteDe(c) || '—', v, fmtDataBR(c.data_pix), c.status === 'data_divergente' ? '⚠️ data ≠ hoje' : 'ok'])
      }
    }
    linhas.push(['', 'TOTAL DO DIA', '', total, '', grupoDia.length + ' comprovantes'])
    linhas.push(['', '', '', '', '', ''])
  }

  await fetchT('https://sheets.googleapis.com/v4/spreadsheets/' + SHEET_ID + '/values/' + encodeURIComponent(aba + '!A1:Z2000') + ':clear', { method: 'POST', headers: gh(token) })
  await fetchT('https://sheets.googleapis.com/v4/spreadsheets/' + SHEET_ID + '/values/' + encodeURIComponent(aba + '!A1') + '?valueInputOption=RAW', { method: 'PUT', headers: { ...gh(token), 'content-type': 'application/json' }, body: JSON.stringify({ values: linhas }) })

  const AZUL = { red: 0.106, green: 0.424, blue: 0.659 }, BRANCO = { red: 1, green: 1, blue: 1 }, CINZA = { red: 0.93, green: 0.95, blue: 0.97 }
  const nCols = 6
  const rowFmt = (r: number, fmt: object, fields: string) => ({ repeatCell: { range: { sheetId, startRowIndex: r, endRowIndex: r + 1, startColumnIndex: 0, endColumnIndex: nCols }, cell: { userEnteredFormat: fmt }, fields } })
  const w = (c: number, px: number) => ({ updateDimensionProperties: { range: { sheetId, dimension: 'COLUMNS', startIndex: c, endIndex: c + 1 }, properties: { pixelSize: px }, fields: 'pixelSize' } })
  const reqs: object[] = [w(0, 270), w(1, 300), w(2, 160), w(3, 105), w(4, 90), w(5, 115)]
  linhas.forEach((row, i) => {
    if (String(row[0]).startsWith('🔒')) reqs.push(rowFmt(i, { backgroundColor: AZUL, textFormat: { bold: true, foregroundColor: BRANCO, fontSize: 11 } }, 'userEnteredFormat(backgroundColor,textFormat)'))
    else if (row[0] === 'Destinatário') reqs.push(rowFmt(i, { backgroundColor: CINZA, textFormat: { bold: true } }, 'userEnteredFormat(backgroundColor,textFormat)'))
    else if (row[1] === 'TOTAL DO DIA') reqs.push(rowFmt(i, { textFormat: { bold: true } }, 'userEnteredFormat.textFormat'))
  })
  await fetchT('https://sheets.googleapis.com/v4/spreadsheets/' + SHEET_ID + ':batchUpdate', { method: 'POST', headers: { ...gh(token), 'content-type': 'application/json' }, body: JSON.stringify({ requests: reqs }) }).catch(() => {})
}

async function fechar(loja: Loja, p: any, quem: string | null) {
  const cs = await paginar<Comp>((from, to) => sb().from('comprovantes_pix').select('*').eq('telegram_chat_id', loja.grupo).gte('recebido_em', p.aberto_em).neq('status', 'duplicado').neq('status', 'nao_comprovante').neq('status', 'incompleto').neq('status', 'apagado').order('recebido_em').range(from, from + 999))
  const groups = agrupaPorDestino((cs || []) as Comp[]); const keys = Object.keys(groups).sort()
  let geral = 0, resumo = '📊 FECHAMENTO DO PIX' + (quem ? ' — ' + quem : '') + '\n'
  resumo += '(' + new Date(p.aberto_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }) + ' → agora)\n\n'
  for (const k of keys) { const g = groups[k]; const soma = g.itens.reduce((s, c) => s + (Number(c.valor) || 0), 0); geral += soma; resumo += '• ' + g.itens.length + ' imagens — ' + nomeGrupo(g) + ' — R$ ' + money(soma) + '\n' }
  resumo += '\n💰 TOTAL: R$ ' + money(geral) + ' · ' + (cs || []).length + ' comprovantes'
  // Comprovante cuja mensagem foi apagada do grupo continua na soma (o PIX existiu), mas
  // o número no grupo fica menor que o do fechamento. Dizer isso AQUI tira a dúvida do
  // "o bot fala 26 e eu só acho 23".
  const { count: apagadosNoPeriodo } = await sb().from('comprovantes_pix')
    .select('id', { count: 'exact', head: true })
    .eq('telegram_chat_id', loja.grupo).gte('recebido_em', p.aberto_em).eq('status', 'apagado')
  // Só conta o apagado que ENTRA no total: o reenvio do mesmo PIX (mesmo ID de transação
  // de um comprovante vivo) não é um comprovante a mais — ficaria 4 onde são 3.
  let apagadosQueContam = apagadosNoPeriodo ?? 0
  if (apagadosQueContam > 0) {
    const { data: todas } = await sb().from('comprovantes_pix').select('status, transacao_id')
      .eq('telegram_chat_id', loja.grupo).gte('recebido_em', p.aberto_em).order('recebido_em')
    const vistos = new Set<string>()
    apagadosQueContam = 0
    for (const c of (todas ?? []) as { status: string | null; transacao_id: string | null }[]) {
      if (['nao_comprovante', 'furo', 'duplicado'].includes(c.status ?? '')) continue
      const tx = String(c.transacao_id ?? '').trim()
      if (tx) { if (vistos.has(tx)) continue; vistos.add(tx) }
      if (c.status === 'apagado') apagadosQueContam++
    }
  }
  if (apagadosQueContam > 0) {
    resumo += '\n🗑 ' + apagadosQueContam + ' comprovante' + (apagadosQueContam === 1 ? '' : 's') + ' com a mensagem já apagada do grupo — seguem contando no total porque o bot leu antes de apagar.'
  }
  await tgSend(loja.token, loja.grupo, resumo)
  // fecha o período e ENFILEIRA o arquivo agrupado (fotos+pdfs+links). Reenviar 30+ de uma
  // vez estoura os 60s e o flood-control do Telegram (o álbum de foto é o 1º a ser barrado —
  // era por isso que sumiam as fotos). Agora o worker manda pausado, em segundo plano.
  const fechadoEm = new Date().toISOString()
  await sb().from('pix_periodos').update({ fechado_em: fechadoEm, fechado_por: quem || null, reenvio_ativo: true, reenvio_cursor: 0 }).eq('id', p.id)
  await disparaReenvio(loja)
  await gravaHistorico(loja, (cs || []) as Comp[], fechadoEm)
}

// ---------- arquivo do fechamento: reenvio PAUSADO em segundo plano ----------
// /fechar só enfileira; este worker manda ~1 item a cada 4s (≈15/min, dentro do limite do
// Telegram), até ~4min por chamada (maxDuration 300 no Pro), e se AUTO-CHAMA até esvaziar.
const BASE = process.env.APP_BASE_URL || 'https://tecnocell-cloud.vercel.app'
async function disparaReenvio(loja: Loja) {
  // Mais tentativas + timeout maior: cold start do Vercel passa dos 8s antigos e derrubava
  // a corrente aqui — uma auto-chamada perdida deixava o arquivo parado no meio até alguém
  // mandar mensagem no grupo ou o cron diário rodar.
  for (let tentativa = 1; tentativa <= 5; tentativa++) {
    try {
      await fetchT(`${BASE}/api/telegram/comprovante?loja=${loja.slug}&job=reenvio`, { method: 'POST', headers: { 'x-telegram-bot-api-secret-token': process.env.TELEGRAM_WEBHOOK_SECRET || '' } }, 20000)
      return
    } catch (e) {
      console.error('[reenvio] disparaReenvio falhou (tentativa ' + tentativa + '/5):', String((e as Error)?.message || e))
      if (tentativa < 5) await new Promise((r) => setTimeout(r, 2000 * tentativa))
    }
  }
  await tgSend(loja.token, loja.grupo, '⚠️ O reenvio das fotos do fechamento falhou agora — ele retoma sozinho na próxima mensagem do grupo.')
}

// Retoma reenvio que ficou pendente (cadeia quebrada no meio). Chamada a cada mensagem
// nova: qualquer movimento no grupo re-acende a fila, sem depender do self-call sobreviver.
async function retomaReenvioPendente(loja: Loja) {
  const { data: pend } = await sb().from('pix_periodos').select('id').eq('telegram_chat_id', loja.grupo).eq('reenvio_ativo', true).limit(1)
  if (pend && pend.length) await disparaReenvio(loja)
}
// Imagem enviada COMO ARQUIVO vira 'document' no Telegram, mas o bot marca 'foto' — aí o
// sendPhoto recusa ("can't use file of type Document as Photo") e a imagem sumia do arquivo.
// Tenta como foto; se recusar, manda como documento (sempre funciona pra imagem).
async function enviaFoto(loja: Loja, fid: string): Promise<boolean> {
  const r = await tgPost(loja.token, 'sendPhoto', { chat_id: loja.grupo, photo: fid })
  if (r && (r as { ok?: boolean }).ok) return true
  const r2 = await tgPost(loja.token, 'sendDocument', { chat_id: loja.grupo, document: fid })
  return Boolean(r2 && (r2 as { ok?: boolean }).ok)
}
async function itensReenvio(loja: Loja, p: { aberto_em: string; fechado_em: string | null }): Promise<Array<Record<string, unknown>>> {
  const ate = p.fechado_em || new Date().toISOString()
  const cs = await paginar<Comp>((from, to) => sb().from('comprovantes_pix').select('*')
    .eq('telegram_chat_id', loja.grupo).gte('recebido_em', p.aberto_em).lte('recebido_em', ate)
    .neq('status', 'duplicado').neq('status', 'nao_comprovante').neq('status', 'incompleto').neq('status', 'apagado')
    .order('recebido_em').range(from, from + 999))
  const groups = agrupaPorDestino((cs || []) as Comp[]); const keys = Object.keys(groups).sort()
  const itens: Array<Record<string, unknown>> = []
  for (const k of keys) {
    const g = groups[k]; const soma = g.itens.reduce((s, c) => s + (Number(c.valor) || 0), 0)
    itens.push({ t: 'h', nome: g.nome, n: g.itens.length, soma })
    for (const c of g.itens) {
      // O comprovante vai junto do item: quando o Telegram não aceita mais o arquivo
      // (mensagem apagada do grupo), é AQUI que dá para saber qual comprovante é.
      const ref = { cid: c.id ?? null, valor: Number(c.valor) || 0, pagador: c.pagador ?? null, hora: c.recebido_em ?? null }
      if (c.formato === 'foto' && c.arquivo_file_id) itens.push({ t: 'foto', fid: c.arquivo_file_id, ...ref })
      else if (c.formato === 'pdf' && c.arquivo_file_id) itens.push({ t: 'pdf', fid: c.arquivo_file_id, ...ref })
      else if (c.formato === 'link' && c.arquivo_url) itens.push({ t: 'link', url: c.arquivo_url, ...ref })
    }
  }
  return itens
}
async function processaReenvio(loja: Loja) {
  const { data: ps } = await sb().from('pix_periodos').select('*').eq('telegram_chat_id', loja.grupo).eq('reenvio_ativo', true).order('fechado_em', { ascending: false }).limit(1)
  const p = (ps || [])[0]; if (!p) return
  const itens = await itensReenvio(loja, p)
  let cur = Number(p.reenvio_cursor) || 0
  const t0 = Date.now()
  // Arquivo que o Telegram recusa no reenvio = a mensagem foi apagada do grupo depois
  // que o bot leu. Antes isso passava em silêncio: o cabeçalho anunciava "26 comprovantes"
  // e o grupo recebia 23 fotos, sem ninguém saber quais 3 faltaram (caso real de 31/12/2026,
  // Teresópolis: 26 no total, 23 no grupo, R$ 439,93 de diferença). Agora marca o
  // comprovante como 'apagado' e avisa no grupo, com valor e pagador de cada um.
  const falhas: Array<{ cid: string | null; valor: number; pagador: string | null; hora: string | null }> = []
  // Janela longa (4min) + reivindicação atômica: um dia típico (<60 itens) sai numa chamada
  // só, sem auto-chamada no meio — que era o ponto que quebrava a corrente. Dois workers
  // acordando juntos não duplicam: a trava do cursor manda a MESMA foto só uma vez.
  while (cur < itens.length && Date.now() - t0 < 240000) {
    // Reivindica o item ATOMICAMENTE (cursor avança só se ninguém pegou antes).
    const { data: reivindicado } = await sb().from('pix_periodos')
      .update({ reenvio_cursor: cur + 1 })
      .eq('id', p.id).eq('reenvio_cursor', cur).select('id')
    if (!reivindicado || reivindicado.length === 0) {
      const { data: atual } = await sb().from('pix_periodos').select('reenvio_cursor').eq('id', p.id).maybeSingle()
      cur = Number((atual as { reenvio_cursor?: number } | null)?.reenvio_cursor) || 0
      continue
    }
    const it = itens[cur]
    let ok = true
    try {
      if (it.t === 'h') await tgSend(loja.token, loja.grupo, '📎 ' + it.nome + ' — ' + it.n + ' comprovantes — R$ ' + money(it.soma as number))
      else if (it.t === 'foto') ok = await enviaFoto(loja, it.fid as string)
      else if (it.t === 'pdf') ok = Boolean(await tgPost(loja.token, 'sendDocument', { chat_id: loja.grupo, document: it.fid }))
      else if (it.t === 'link') await tgSend(loja.token, loja.grupo, '🔗 ' + it.url)
    } catch (e) { ok = false; console.error('[reenvio item]', String((e as Error)?.message || e)) }
    if (!ok && (it.t === 'foto' || it.t === 'pdf')) {
      falhas.push({ cid: (it.cid as string) ?? null, valor: Number(it.valor) || 0, pagador: (it.pagador as string) ?? null, hora: (it.hora as string) ?? null })
      if (it.cid) await sb().from('comprovantes_pix').update({ status: 'apagado' }).eq('id', it.cid as string)
    }
    cur++
    if (cur < itens.length && Date.now() - t0 < 240000) await new Promise((r) => setTimeout(r, 4000))
  }
  if (cur >= itens.length) {
    // finaliza só quem realmente desligou a flag (evita 2x 'completo' com workers duplos)
    const { data: finalizou } = await sb().from('pix_periodos').update({ reenvio_ativo: false }).eq('id', p.id).eq('reenvio_ativo', true).select('id')
    if (finalizou && finalizou.length) {
      await tgSend(loja.token, loja.grupo, '✅ Arquivo do fechamento completo — ' + itens.length + ' itens enviados.')
      if (falhas.length) {
        const soma = falhas.reduce((s, f) => s + f.valor, 0)
        const linhas = falhas
          .sort((a, b) => String(a.hora ?? '').localeCompare(String(b.hora ?? '')))
          .map((f) => '• ' + (f.hora ? new Date(f.hora).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }) : '?') + ' — R$ ' + money(f.valor) + ' — ' + (f.pagador || 'sem pagador'))
        await tgSend(loja.token, loja.grupo,
          '⚠️ ' + falhas.length + ' comprovante' + (falhas.length === 1 ? '' : 's') + ' do fechamento NÃO estão mais no grupo (mensagem apagada) e por isso não vieram abaixo:\n'
          + linhas.join('\n')
          + '\n\nSomam R$ ' + money(soma) + ' e CONTINUAM contando no total — o bot já tinha lido antes de a mensagem ser apagada.')
      }
    }
  } else {
    await disparaReenvio(loja) // continua numa próxima chamada (fora dos 60s)
  }
}

// ---------- pipeline de uma mensagem ----------
async function processa(loja: Loja, update: any) {
  // REDE DE SEGURANÇA: se um /fechar deixou o reenvio de fotos pendente (a cadeia quebrou
  // no meio), qualquer mensagem nova no grupo retoma de onde parou. Custo ~0 (1 query).
  try { await retomaReenvioPendente(loja) } catch (e) { console.error('retoma reenvio:', e) }
  const m = update.message || update.channel_post
  if (!m || !m.chat || m.chat.id !== loja.grupo) return
  const txt = (m.text || '').trim().toLowerCase()
  const semBarra = txt.replace(/^\//, '') // '/corrigir' e 'corrigir' viram 'corrigir' — comando não exige a barra
  const quem = m.from ? ((m.from.first_name || '') + (m.from.last_name ? ' ' + m.from.last_name : '')).trim() : null
  if (semBarra.startsWith('abrir')) { await abrir(loja, quem); await escreveSheet(loja); return }
  if (semBarra.startsWith('revisar')) {
    // ESPELHO REMOVIDO: o grupo tem mensagem que SOME (auto-delete/limpeza) e "sumiu do
    // Telegram" NÃO quer dizer "comprovante inválido" — o pagamento é real. Marcar apagado
    // por isso zerava o caixa. /revisar agora só RELÊ os comprovantes do período.
    await disparaReler(loja, 0)
    await tgSend(loja.token, loja.grupo, '🔄 Relendo todos os comprovantes do período... aviso quando terminar.')
    return
  }
  if (semBarra.startsWith('fechar')) { const p = await periodoAberto(loja.grupo); if (p) await fechar(loja, p, quem); else await tgSend(loja.token, loja.grupo, 'ℹ️ Não há contagem aberta. Use /abrir primeiro.'); await escreveSheet(loja); return }
  if (semBarra.startsWith('cliente')) {
    const nome = (m.text || '').trim().replace(/^\//, '').slice('cliente'.length).trim() // tira o 'cliente' (com ou sem barra)
    const alvo = m.reply_to_message?.message_id
    if (!alvo) { await tgSend(loja.token, loja.grupo, 'ℹ️ Responda o comprovante (foto/PDF) com /cliente NOME'); return }
    if (!nome) { await tgSend(loja.token, loja.grupo, 'ℹ️ Uso: /cliente NOME (respondendo o comprovante)'); return }
    const { data: comp } = await sb().from('comprovantes_pix').select('pagador').eq('telegram_chat_id', loja.grupo).eq('telegram_message_id', alvo).maybeSingle()
    const { error } = await sb().from('comprovantes_pix').update({ cliente_sistema: nome }).eq('telegram_chat_id', loja.grupo).eq('telegram_message_id', alvo)
    if (error) { await tgSend(loja.token, loja.grupo, '❌ Não achei o comprovante. Responda direto na foto/PDF.'); return }
    const pagador = ((comp as { pagador?: string | null } | null)?.pagador || '').trim()
    if (pagador) { await sb().from('pix_aliases').upsert({ telegram_chat_id: loja.grupo, pagador_norm: normNome(pagador) || 'SEM PAGADOR', pagador, cliente: nome }, { onConflict: 'telegram_chat_id,pagador_norm' }) }
    await tgSend(loja.token, loja.grupo, '✅ Cliente: ' + nome + (pagador ? '\n🔗 Link salvo: ' + pagador + ' → ' + nome : ''))
    try { await escreveSheet(loja) } catch (e) { console.error('sheet cliente:', e) }
    return
  }
  if (semBarra.startsWith('corrigir')) {
    const alvo = m.reply_to_message?.message_id
    if (!alvo) { await tgSend(loja.token, loja.grupo, 'ℹ️ Responda o comprovante com /corrigir pra forçar a soma.'); return }
    const { data: comp } = await sb().from('comprovantes_pix').select('id, extraido_raw').eq('telegram_chat_id', loja.grupo).eq('telegram_message_id', alvo).maybeSingle()
    if (!comp) { await tgSend(loja.token, loja.grupo, '❌ Não achei o comprovante.'); return }
    await sb().from('comprovantes_pix').update({ status: 'extraido', extraido_raw: { ...((comp.extraido_raw as object) || {}), forcado: true } }).eq('id', (comp as { id: string }).id)
    await tgSend(loja.token, loja.grupo, '✅ Comprovante forçado a somar (não será mais marcado duplicado).')
    try { await escreveSheet(loja) } catch (e) { console.error('sheet corrigir:', e) }
    return
  }
  if (semBarra.startsWith('eliminar')) {
    const alvo = m.reply_to_message?.message_id
    if (!alvo) { await tgSend(loja.token, loja.grupo, 'ℹ️ Responda a imagem do comprovante com /eliminar pra tirar da soma.'); return }
    const { data: comp } = await sb().from('comprovantes_pix').select('id').eq('telegram_chat_id', loja.grupo).eq('telegram_message_id', alvo).maybeSingle()
    if (!comp) { await tgSend(loja.token, loja.grupo, '❌ Não achei o comprovante.'); return }
    await sb().from('comprovantes_pix').update({ status: 'apagado' }).eq('id', (comp as { id: string }).id)
    await tgSend(loja.token, loja.grupo, '🗑️ Comprovante eliminado — saiu da soma.')
    try { await escreveSheet(loja) } catch (e) { console.error('sheet eliminar:', e) }
    return
  }
  if (semBarra.startsWith('valor')) {
    const alvo = m.reply_to_message?.message_id
    const bruto = (m.text || '').trim().replace(/^\//, '').slice('valor'.length).trim() // tira o 'valor' (com ou sem barra)
    if (!alvo) { await tgSend(loja.token, loja.grupo, 'ℹ️ Responda o comprovante (foto/PDF) com /valor NUMERO'); return }
    const novo = parseValor(bruto)
    if (novo == null || novo <= 0) { await tgSend(loja.token, loja.grupo, 'ℹ️ Uso: /valor NUMERO (ex: /valor 67) — respondendo o comprovante'); return }
    const { data: comp } = await sb().from('comprovantes_pix').select('id, valor, extraido_raw').eq('telegram_chat_id', loja.grupo).eq('telegram_message_id', alvo).maybeSingle()
    if (!comp) { await tgSend(loja.token, loja.grupo, '❌ Não achei o comprovante.'); return }
    const c = comp as { id: string; valor?: number | null; extraido_raw?: Record<string, unknown> | null }
    const antigo = c.valor ?? null
    const rawAnt = c.extraido_raw || {}
    const original = rawAnt.valor_original != null ? (rawAnt.valor_original as number) : (antigo ?? novo)
    await sb().from('comprovantes_pix').update({
      valor: novo,
      extraido_raw: { ...rawAnt, valor: novo, valor_original: original, corrigido_manual: true },
    }).eq('id', c.id)
    await tgSend(loja.token, loja.grupo, `✅ Valor: R$ ${money(novo)}${antigo != null && antigo !== novo ? ` (era R$ ${money(antigo)})` : ''}`)
    try { await escreveSheet(loja) } catch (e) { console.error('sheet valor:', e) }
    return
  }

  const t = tipo(m)
  if (!t) {
    // texto solto logo abaixo do comprovante = nome do comprador (nome no Pix nem sempre é quem comprou)
    const nome = (m.text || '').trim()
    if (nome && !nome.startsWith('/')) {
      const { data: prev } = await sb().from('comprovantes_pix').select('id, pagador')
        .eq('telegram_chat_id', loja.grupo).lt('telegram_message_id', m.message_id)
        .neq('status', 'nao_comprovante').neq('status', 'apagado')
        .order('telegram_message_id', { ascending: false }).limit(1).maybeSingle()
      const comp = prev as { id: string; pagador: string | null } | null
      if (comp) {
        await sb().from('comprovantes_pix').update({ cliente_sistema: nome }).eq('id', comp.id)
        const pagador = (comp.pagador || '').trim()
        if (pagador) { await sb().from('pix_aliases').upsert({ telegram_chat_id: loja.grupo, pagador_norm: normNome(pagador) || 'SEM PAGADOR', pagador, cliente: nome }, { onConflict: 'telegram_chat_id,pagador_norm' }) }
        await tgSend(loja.token, loja.grupo, '✅ Comprador: ' + nome + (pagador ? ' 🔗 ' + pagador + ' → ' + nome : ''))
        try { await escreveSheet(loja) } catch (e) { console.error('sheet texto:', e) }
      }
    }
    return
  }
  const { data: novo, error: upErr } = await sb().from('comprovantes_pix').upsert({
    telegram_chat_id: loja.grupo, telegram_message_id: m.message_id, recebido_em: new Date((m.date || 0) * 1000).toISOString(),
    formato: t.f, arquivo_file_id: 'fid' in t ? t.fid : null, arquivo_url: 'url' in t ? t.url : null, status: 'recebido',
  }, { onConflict: 'telegram_chat_id,telegram_message_id' }).select().maybeSingle()
  if (upErr) console.error('upsert comprovante:', upErr.message)

  // nome do comprador como LEGENDA da imagem (m.caption): "manda a foto + nome junto"
  if (m.caption && novo) {
    const cap = String(m.caption).trim()
    if (cap && !cap.startsWith('/')) { await sb().from('comprovantes_pix').update({ cliente_sistema: cap }).eq('id', (novo as Comp).id) }
  }

  // LÊ O RECÉM-CHEGADO PRIMEIRO. Antes a planilha rodava antes da leitura e, se o Google
  // travasse a conexão (sem timeout), a função congelava e o comprovante ficava "não lido"
  // (tentativas=0). Agora cada etapa é ISOLADA: uma travar não impede a próxima, e a leitura
  // do novo acontece antes de qualquer coisa que possa demorar (planilha/dedup).
  try { if (novo && (novo as Comp).status === 'recebido') await extraiUm(loja, novo as Comp) } catch (e) { console.error('extraiUm novo:', e) }
  try { await escreveSheet(loja) } catch (e) { console.error('sheet1:', e) }
  try {
    await extraiPendentes(loja, DRENA_POR_MSG) // drena atrasados (backlog)
    await deduplica(loja)
    await escreveSheet(loja)
  } catch (e) { console.error('drena/dedup:', e) }
}

// Cron da Vercel chama por GET. Só re-dispara reenvio pendente das duas lojas —
// rede de segurança pra quando o grupo fica parado (ex.: fechamento à noite).
export async function GET(req: Request) {
  if (process.env.CRON_SECRET && req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ erro: 'não autorizado' }, { status: 401 })
  }
  const { searchParams } = new URL(req.url)
  if (searchParams.get('job') !== 'retomar') return NextResponse.json({ ok: true })
  after(async () => {
    for (const slug of ['petropolis', 'teresopolis']) {
      const l = lojaDe(slug)
      if (!l || !l.token || !l.grupo) continue
      try { await retomaReenvioPendente(l as Loja) } catch (e) { console.error('retomar ' + slug + ':', e) }
    }
  })
  return NextResponse.json({ ok: true })
}

export async function POST(req: Request) {
  if (req.headers.get('x-telegram-bot-api-secret-token') !== process.env.TELEGRAM_WEBHOOK_SECRET) return new NextResponse('forbidden', { status: 401 })
  const loja = lojaDe(new URL(req.url).searchParams.get('loja') || '')
  if (!loja || !loja.token || !loja.grupo) return NextResponse.json({ ok: true }) // loja desconhecida/sem config — ignora
  // auto-chamada do worker do arquivo pausado (não é update do Telegram)
  if (new URL(req.url).searchParams.get('job') === 'reenvio') {
    after(async () => { try { await processaReenvio(loja as Loja) } catch (e) { console.error('reenvio:', e) } })
    return NextResponse.json({ ok: true })
  }
  if (new URL(req.url).searchParams.get('job') === 'reler') {
    const cursor = Number(new URL(req.url).searchParams.get('cursor') || 0)
    after(async () => { try { await processaReler(loja as Loja, cursor) } catch (e) { console.error('reler:', e) } })
    return NextResponse.json({ ok: true })
  }
  if (new URL(req.url).searchParams.get('job') === 'backfill') {
    after(async () => { try { await backfillHistorico(loja as Loja) } catch (e) { console.error('backfill:', e) } })
    return NextResponse.json({ ok: true })
  }
  let update: unknown
  try { update = await req.json() } catch { return NextResponse.json({ ok: true }) }
  // Responde 200 NA HORA e processa DEPOIS (after): extração Sonnet + planilha passam de 60s
  // no cold-start → o Telegram dava "Read timeout" e REENVIAVA. after() roda pós-resposta.
  after(async () => { try { await processa(loja as Loja, update) } catch (e) { console.error('comprovante webhook:', e) } })
  return NextResponse.json({ ok: true }) // 200 imediato — sem retry-storm do Telegram
}
