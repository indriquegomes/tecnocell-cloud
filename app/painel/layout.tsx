import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { PainelShell } from '@/components/PainelShell'
import { ChatWidget } from '@/components/ChatWidget'
import { AlertaErros } from '@/components/AlertaErros'
import { NavProgress } from '@/components/NavProgress'
import { BotaoSair } from '@/components/BotaoSair'
import { createServiceClient, permissoesEfetivas, configAcesso } from '@/lib/supabase/server'
import { permissaoPorRota, temPermissao, temAlgumaPermissao } from '@/lib/permissoes'
import { acessoBloqueado } from '@/lib/acesso'
import { lojasDoUsuario } from '@/lib/lojas-usuario'
import { formatBRL } from '@/lib/utils'
import { lembretesDeCaixa, HORARIOS_PADRAO, type HorariosCaixa, type Lembrete as AvisoCaixa } from '@/lib/lembrete-caixa'
import { pendentesDeHoje, hojeSP, diasAtras, type Lembrete, type LembretePendente } from '@/lib/lembretes'

export default async function PainelLayout({ children }: { children: React.ReactNode }) {
  const h = await headers()
  const email    = h.get('x-user-email') ?? ''
  const userId   = h.get('x-user-id')   ?? ''
  const pathname = h.get('x-pathname')  ?? ''

  let nome        = email.split('@')[0]
  let permissoes: string[] = []
  let isMaster    = false
  let ativo       = true
  let cargoId: string | null = null

  if (userId) {
    try {
      const supabase = await createServiceClient()
      const { data } = await supabase.from('perfis').select('nome').eq('id', userId).maybeSingle()
      if (data) nome = data.nome ?? nome
      // permissões efetivas (via cargo dinâmico, se houver) — já traz cargoId
      // junto, pra não precisar consultar perfis de novo lá embaixo.
      const ef = await permissoesEfetivas(userId)
      permissoes = ef.permissoes
      isMaster   = ef.isMaster
      ativo      = ef.ativo
      cargoId    = ef.cargoId
    } catch {}
  }

  // Conta desativada → logout
  if (!ativo) redirect('/api/auth/signout')

  // Restrição de horário/dias — Master (dono) sempre entra.
  if (userId && !isMaster) {
    const motivo = acessoBloqueado(await configAcesso(userId))
    if (motivo) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-gray-50 px-6 text-center">
          <div className="text-5xl">🔒</div>
          <h1 className="text-xl font-bold text-gray-800">Fora do horário de acesso</h1>
          <p className="max-w-sm text-sm text-gray-500">{motivo}</p>
          {/* logout via form POST (nunca <Link>/GET: o Next prefetcha e desloga sozinho)
              + limpa a sessão do navegador (ver components/BotaoSair.tsx) */}
          <BotaoSair className="rounded-xl bg-gray-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-gray-900 transition">
            Sair
          </BotaoSair>
        </div>
      )
    }
  }

  // Checa permissão para a rota atual
  const permNecessaria = permissaoPorRota(pathname)
  if (permNecessaria && !temAlgumaPermissao(permissoes, permNecessaria, isMaster)) {
    redirect('/painel?acesso=negado')
  }

  // ── PAINEL FINANCEIRO EM TELA CHEIA (protótipo aprovado) ────────────────
  // A tela tem a barra lateral DELA (250px, Início/Metas/Nova movimentação).
  // Dentro da casca do sistema apareciam duas barras e a tela deixava de ser a
  // aprovada. Aqui ele roda sozinho, com autenticação e permissão já checadas
  // acima (a rota segue protegida por 'financeiro').
  if (pathname.startsWith('/painel/painel-financeiro') || pathname.startsWith('/painel/particular')) {
    return <div className="min-h-screen" style={{ background: '#F7F3EA' }}>{children}</div>
  }

  // ── Avisos da barra: caixa aberto fora de hora + rotinas da equipe ("Maria Eduarda Kappler da Silva conferir
  //    caixa 18:30"). Um caixa passou a noite aberto em 13/07 — o sistema sabia e não
  //    avisava ninguém.
  let avisosCaixa: AvisoCaixa[] = []
  let rotinas: LembretePendente[] = []
  let badges: Record<string, number> = {}

  if (userId) {
    try {
      const supabase = await createServiceClient()
      const podePdv = temPermissao(permissoes, 'pdv', isMaster)
      const hoje = hojeSP().data

      // As 2 contagens de badge rodavam SEQUENCIALMENTE depois deste bloco —
      // cada round-trip extra aqui se repete em TODA navegação do painel.
      // Juntando tudo num Promise.all só: mesmo tanto de consultas, mas em
      // paralelo em vez de uma fila.
      const [caixasRes, cfgRes, lojasRes, lembretesRes, feitosRes, perguntasRes, mensagensRes] = await Promise.all([
        podePdv ? supabase.from('caixas').select('id, aberto_em, loja_id').eq('status', 'aberto') : Promise.resolve({ data: [] }),
        podePdv ? supabase.from('configuracoes').select('valor').eq('chave', 'pdv').maybeSingle() : Promise.resolve({ data: null }),
        podePdv ? supabase.from('lojas').select('id, nome') : Promise.resolve({ data: [] }),
        supabase.from('lembretes').select('id, titulo, descricao, perfil_id, cargo_id, hora, dias, ativo, tipo, valor, chave_pix, dia_mes, valor_auto').eq('ativo', true),
        // 7 dias: o lembrete de PAGAMENTO fica pendente até ser marcado, então o
        // "feito" pode ser de ontem (salário de sexta marcado no sábado).
        supabase.from('lembretes_feitos').select('lembrete_id, perfil_id, feito_em, data').gte('data', diasAtras(hoje, 7)),
        supabase.from('integracoes_mercado_livre_perguntas').select('*', { count: 'exact', head: true }).eq('respondida', false),
        supabase.from('integracoes_mercado_livre_mensagens').select('*', { count: 'exact', head: true }).eq('lida', false).eq('autor', 'comprador'),
      ])

      if (podePdv) {
        const nomeLoja: Record<string, string> = Object.fromEntries(((lojasRes.data ?? []) as { id: string; nome: string }[]).map((l) => [l.id, l.nome]))
        const cfg = ((cfgRes.data as { valor?: Record<string, string> } | null)?.valor ?? {}) as Record<string, string>
        const horarios: HorariosCaixa = {
          semana: cfg.hora_fechar_semana || HORARIOS_PADRAO.semana,
          sabado: cfg.hora_fechar_sabado || HORARIOS_PADRAO.sabado,
        }
        avisosCaixa = lembretesDeCaixa(
          ((caixasRes.data ?? []) as { id: string; aberto_em: string; loja_id: string | null }[]).map((c) => ({
            id: c.id,
            aberto_em: c.aberto_em,
            loja: c.loja_id ? (nomeLoja[c.loja_id] ?? null) : null,
          })),
          horarios,
        )
      }

      rotinas = pendentesDeHoje(
        (lembretesRes.data ?? []) as Lembrete[],
        feitosRes.data ?? [],
        userId,
        cargoId,
        new Date(),
        isMaster,
      )

      // Aviso de pagamento com VALOR CALCULADO (valor_auto = 'meta_do_mes'): o número sai
      // da mesma conta da tela Financeiro → Comissão. É só para mostrar — o `valor` gravado
      // no lembrete continua nulo, então marcar como pago não lança nada por conta própria
      // (o lançamento é o da tela). Só roda quando o aviso está pendente de fato.
      const auto = new Map(
        ((lembretesRes.data ?? []) as unknown as { id: string; valor_auto: string | null }[])
          .filter((l) => l.valor_auto === 'meta_do_mes').map((l) => [l.id, l.valor_auto]),
      )
      if (auto.size && rotinas.some((r) => auto.has(r.id))) {
        try {
          const { calcularComissaoDoMes } = await import('@/lib/comissao-mes')
          const doMes = await calcularComissaoDoMes(hoje.slice(0, 7))
          const linhas = doMes?.linhas ?? []
          const total = linhas.reduce((s, l) => s + l.valorMeta, 0)
          const detalhe = linhas
            .filter((l) => l.valorMeta > 0)
            .map((l) => `${l.loja.nome}: ${formatBRL(l.valorMeta)} (${formatBRL(l.metaCada)} × ${l.vendedoras.length})`)
            .join(' · ')
          for (const r of rotinas) {
            if (!auto.has(r.id)) continue
            r.valor = total > 0 ? total : null
            if (detalhe) r.descricao = `${r.descricao ? r.descricao + ' ' : ''}Meta do mês: ${detalhe}.`
          }
        } catch {}
      }

      if (perguntasRes.count) {
        badges['/painel/integracoes/mercado-livre/perguntas'] = perguntasRes.count
      }
      if (mensagensRes.count) {
        badges['/painel/integracoes/mercado-livre/mensagens'] = mensagensRes.count
      }
    } catch {}
  }

  // ── Faltas pendentes (aviso no topo, some quando justificada) ──
  let faltasPendentes: { id: string; nome: string; data: string; horas: number }[] = []
  let minhasFaltasPendentes: { data: string; horas: number }[] = []
  if (userId) {
    try {
      const supabase = await createServiceClient()
      const { data: faltas } = await supabase.from('banco_horas')
        .select('id, usuario_id, horas, data')
        .eq('motivo', 'falta')
        .eq('confirmado', false)
        .order('data', { ascending: false })
      const lista = (faltas ?? []) as { id: string; usuario_id: string; horas: number; data: string }[]
      if (isMaster) {
        const ids = [...new Set(lista.map((f) => f.usuario_id))]
        const { data: ps } = ids.length ? await supabase.from('perfis').select('id, nome').in('id', ids) : { data: [] }
        const nomes = Object.fromEntries(((ps ?? []) as { id: string; nome: string }[]).map((p) => [p.id, p.nome]))
        faltasPendentes = lista.map((f) => ({ id: f.id, nome: nomes[f.usuario_id] ?? '—', data: f.data, horas: f.horas }))
      } else {
        minhasFaltasPendentes = lista.filter((f) => f.usuario_id === userId).map((f) => ({ data: f.data, horas: f.horas }))
      }
    } catch {}
  }

  // ── Feriados municipais em 7 dias (aviso pro master) ──
  let avisosFeriados: { cidade: string; nome: string }[] = []
  if (userId && !isMaster) {
    try {
      const supabase = await createServiceClient()
      const d7 = new Date(); d7.setDate(d7.getDate() + 7)
      const data7 = d7.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
      const { data: fers } = await supabase.from('feriados').select('cidade, nome').eq('data', data7).neq('cidade', 'todas')
      avisosFeriados = (fers ?? []).map((f) => ({ cidade: f.cidade as string, nome: f.nome as string }))
    } catch {}
  }

  // Loja ativa da sessão + lojas operáveis (pro seletor do topo). Fail-open: se
  // falhar, fica sem seletor e sem filtro — não quebra o painel.
  let lojasOperaveis: { id: string; nome: string }[] = []
  let lojaAtivaId = ''
  try {
    const lj = await lojasDoUsuario()
    lojasOperaveis = lj.operaveis
    lojaAtivaId = lj.ativa?.id ?? ''
  } catch {}

  return (
    <>
      <NavProgress />
      <PainelShell
        email={email}
        nome={nome}
        permissoes={permissoes}
        isMaster={isMaster}
        lojas={lojasOperaveis}
        lojaAtivaId={lojaAtivaId}
        avisosCaixa={avisosCaixa}
        rotinas={rotinas}
        badges={badges}
        avisosFeriados={avisosFeriados}
        faltasPendentes={faltasPendentes}
        minhasFaltasPendentes={minhasFaltasPendentes}
      >
        {children}
      </PainelShell>
      <ChatWidget tipo={temPermissao(permissoes, 'chat_ia', isMaster) ? 'funcionario' : 'cliente'} />
      {/* Aviso de problema na tela: só para o master. O componente e a rota
          /api/erros/novos já estão no repositório; a rota também confere o master,
          então montar aqui não abre o dado para ninguém. */}
      {isMaster && <AlertaErros />}
    </>
  )
}
