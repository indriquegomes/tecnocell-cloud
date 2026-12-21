import { createServiceClient } from '@/lib/supabase/server'
import { ConfigForm } from './ConfigForm'
import { SenhaLiberacaoForm } from './SenhaLiberacaoForm'
import { TesteSenhaLiberacao } from './TesteSenhaLiberacao'
import { lerEntregasLoja, zonasDaLoja } from '@/lib/entregas-lojas'
import { lerHorarioLoja } from '@/lib/horario-loja'

export default async function ConfiguracoesPage() {
  const supabase = await createServiceClient()

  const [{ data: configEmpresa }, { data: configPdv }, { data: configEntregas }, { data: configTrocas }, { data: lojas }] = await Promise.all([
    supabase.from('configuracoes').select('valor').eq('chave', 'empresa').maybeSingle(),
    supabase.from('configuracoes').select('valor').eq('chave', 'pdv').maybeSingle(),
    supabase.from('configuracoes').select('valor').eq('chave', 'entregas').maybeSingle(),
    supabase.from('configuracoes').select('valor').eq('chave', 'trocas').maybeSingle(),
    supabase.from('lojas').select('id, nome').order('nome'),
  ])

  const dados = (configEmpresa?.valor ?? {}) as Record<string, string>
  const dadosPdv = (configPdv?.valor ?? {}) as Record<string, number>
  const dadosEntregas = (configEntregas?.valor ?? {}) as Record<string, { semana?: string; sabado?: string }>
  const dadosTrocas = (configTrocas?.valor ?? {}) as Record<string, number>

  // Horários de entrega: um jogo por loja (cada uma tem as suas zonas). A chave antiga
  // (`entregas`, só Petrópolis) entra como valor inicial de Petrópolis quando a loja
  // ainda não tem o próprio.
  const entregasLojas: { slug: string; nome: string; zonas: { key: string; label: string; semana: string; sabado: string }[] }[] = []
  const horariosLojas: { slug: string; nome: string; semana: string; sabado: string; domingo: string }[] = []
  for (const l of lojas ?? []) {
    const slug = (l.nome ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()
    const horario = await lerHorarioLoja(supabase, l.id)
    horariosLojas.push({ slug, nome: l.nome, semana: horario.semana, sabado: horario.sabado, domingo: horario.domingo })
    const zonas = zonasDaLoja(l.nome)
    if (zonas.length === 0) continue
    const salvas = await lerEntregasLoja(supabase, l.id)
    const base = salvas.length ? salvas : (slug === 'petropolis'
      ? zonas.map((z) => ({ key: z.key, label: z.label, semana: dadosEntregas[z.key]?.semana ?? '', sabado: dadosEntregas[z.key]?.sabado ?? '' }))
      : zonas.map((z) => ({ key: z.key, label: z.label, semana: '', sabado: '' })))
    entregasLojas.push({ slug, nome: l.nome, zonas: base })
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h2 className="text-2xl font-bold text-gray-900">Configurações</h2>
      <ConfigForm dados={dados} dadosPdv={dadosPdv} dadosEntregas={dadosEntregas} dadosTrocas={dadosTrocas} entregasLojas={entregasLojas} horariosLojas={horariosLojas} />
      <SenhaLiberacaoForm />
      <TesteSenhaLiberacao />
    </div>
  )
}
