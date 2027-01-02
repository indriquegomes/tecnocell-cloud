export const ROTAS_PERMISSAO: Record<string, string | string[]> = {
  '/painel/pdv':           'pdv',
  '/painel/pedidos-app':   'pdv',
  '/painel/vendas':        'vendas',
  '/painel/devolucoes':    'devolucoes',
  '/painel/financeiro':    'financeiro',
  '/painel/painel-financeiro': 'financeiro',
  '/painel/particular':    'master',   // contas particulares do dono: só ele vê
  '/painel/estoque':       'estoque',
  '/painel/trocas':        'estoque',   // a tela mostra custo de peça: mesma permissão das ações dela
  '/painel/estoque/transferencias': 'estoque',
  '/painel/estoque/encomendas': 'estoque',
  '/painel/estoque/pedidos-sem-estoque': 'estoque',
  '/painel/depositos':     'estoque',
  '/painel/clientes':      'clientes',
  '/painel/clientes-app':  'clientes',
  '/painel/produtos':      'produtos',
  '/painel/produtos/importar': 'produtos',
  '/painel/categorias':    'produtos',
  '/painel/marcas':        'produtos',
  '/painel/tabelas-preco': 'produtos',
  '/painel/catalogo':      'produtos',
  '/painel/os':            'os',
  '/painel/os/checklists': 'os',
  '/painel/relatorios':        'relatorios',
  '/painel/painel-vendedor':  'master',
  '/painel/saude':            'master',
  '/painel/contabilidade':    'master',
  '/painel/metas':            'metas',
  '/painel/rh':               'master',
  '/painel/escala':           'master',
  '/painel/lembretes':        'lembretes',
  '/painel/compras':       ['compras', 'notas_entrada'],
  '/painel/pedidos':       'pedidos',
  '/painel/usuarios':      'usuarios',
  '/painel/cargos':        'usuarios',
  '/painel/lojas':            'usuarios',
  '/painel/formas-pagamento': 'usuarios',
  '/painel/maquinas-cartao':  'usuarios',
  '/painel/configuracoes':    'usuarios',
  '/painel/componentes':      'usuarios',
  '/painel/vales-credito':    'financeiro',
  '/painel/contas':           'financeiro',
  '/painel/fiados':           ['financeiro', 'fiados'],
  '/painel/fechamento-mes':    'financeiro',
  '/painel/pagamentos-recorrentes': 'financeiro',
  '/painel/promocoes':        'produtos',
  '/painel/loja':             'produtos',
  '/painel/chat':             'chat_ia',
  '/painel/freelancers':        'master',
  '/painel/integracoes':                    'integracoes',
  '/painel/integracoes/lojas':               'integracoes',
  '/painel/integracoes/produtos':            'integracoes',
  '/painel/integracoes/pedidos':             'integracoes',
  '/painel/integracoes/sincronizacoes':      'integracoes',
  '/painel/integracoes/mensagens':           'integracoes',
  '/painel/integracoes/financeiras':         'integracoes',
  '/painel/integracoes/expedicao':           'integracoes',
  '/painel/integracoes/drop-shipping':       'integracoes',
}

export const TODAS_PERMISSOES = [
  // Módulos — acesso à área
  { grupo: 'Módulos',  key: 'pdv',        label: 'PDV / Caixa',         desc: 'Acessar o ponto de venda e operação de caixa' },
  { grupo: 'Módulos',  key: 'vendas',     label: 'Vendas',               desc: 'Ver histórico de vendas' },
  { grupo: 'Módulos',  key: 'devolucoes', label: 'Devoluções',           desc: 'Registrar e consultar devoluções' },
  { grupo: 'Módulos',  key: 'os',         label: 'Ordens de Serviço',    desc: 'Assistência técnica e reparos' },
  { grupo: 'Módulos',  key: 'pedidos',    label: 'Pedidos',              desc: 'Orçamentos e pedidos de clientes' },
  { grupo: 'Módulos',  key: 'clientes',   label: 'Clientes',             desc: 'Ver e editar clientes e fornecedores' },
  { grupo: 'Módulos',  key: 'produtos',   label: 'Produtos',             desc: 'Catálogo, categorias e tabelas de preço' },
  { grupo: 'Módulos',  key: 'estoque',    label: 'Estoque',              desc: 'Movimentações e depósitos' },
  { grupo: 'Módulos',  key: 'compras',    label: 'Compras',              desc: 'Notas de entrada' },
  { grupo: 'Módulos',  key: 'notas_entrada', label: 'Notas de Entrada', desc: 'Dar entrada de mercadoria (compras)' },
  { grupo: 'Módulos',  key: 'financeiro', label: 'Financeiro',           desc: 'A receber, a pagar e lançamentos' },
  { grupo: 'Módulos',  key: 'fiados',     label: 'Fiados & Cobranças',   desc: 'Ver quem deve e mandar cobrança no WhatsApp' },
  { grupo: 'Módulos',  key: 'relatorios', label: 'Relatórios',           desc: 'Relatórios gerenciais e indicadores' },
  { grupo: 'Módulos',  key: 'metas',      label: 'Metas',                desc: 'Configurar metas e faixas de premiação por loja' },
  { grupo: 'Módulos',  key: 'rh',         label: 'RH / Equipe',          desc: 'Espelho de ponto, horários e tarefas da equipe' },
  { grupo: 'Módulos',  key: 'lembretes',  label: 'Tarefas da Equipe',    desc: 'Criar e editar as tarefas diárias da equipe (quem faz o quê, marcar feito)' },
  { grupo: 'Módulos',  key: 'usuarios',   label: 'Usuários',             desc: 'Gerenciar contas e permissões' },
  { grupo: 'Módulos',  key: 'chat_ia',    label: 'Chat com IA',          desc: 'Usar o assistente de IA (enxerga estoque, financeiro e clientes)' },
  { grupo: 'Módulos',  key: 'motoboy',    label: 'Motoboy',              desc: 'Registro de rotas do motoboy (só o motoboy usa)' },
  { grupo: 'Módulos',  key: 'integracoes', label: 'Integrações',          desc: 'E-commerce, marketplace, pagamento, logística e drop shipping (inclui ver o catálogo com preço de venda e estoque)' },

  // Limites de operação — o que pode FAZER dentro do módulo (segurança de balcão)
  { grupo: 'Limites',  key: 'venda_desconto',   label: 'Dar desconto',            desc: 'Aplicar desconto na venda no PDV' },
  { grupo: 'Limites',  key: 'produto_custo',     label: 'Ver/editar custo',        desc: 'Ver e alterar o preço de custo dos produtos' },
  { grupo: 'Limites',  key: 'venda_abaixo_minimo', label: 'Vender abaixo do mínimo', desc: 'Fechar venda com preço abaixo do piso do produto' },
  { grupo: 'Limites',  key: 'crediario_receber', label: 'Receber crediário',       desc: 'Registrar pagamento de fiado' },
  { grupo: 'Limites',  key: 'credito_limite',    label: 'Alterar limite de crédito', desc: 'Mudar o limite de crédito das pessoas' },
  // Criar/editar/apagar lançamento solto no Financeiro (o único lugar onde dá para
  // inventar uma linha de dinheiro). Ver `lib/validacao-lancamento.ts`.
  { grupo: 'Limites',  key: 'financeiro_lancar', label: 'Criar lançamento no Financeiro', desc: 'Criar, editar e apagar lançamento manual (sem isso, só opera o que os fluxos geram)' },
  // Trocar a chave que o bot do WhatsApp manda ao cliente (tela Contas e botão "PIX do
  // dia para esta conta"). É a chave que decide para onde o dinheiro do cliente vai: um
  // clique errado manda o PIX da loja para a conta de outra pessoa. Por isso não vem de
  // graça com o módulo Financeiro — é permissão própria, só de quem o dono liberar.
  { grupo: 'Limites',  key: 'pix_do_dia', label: 'Trocar o PIX do dia', desc: 'Escolher a chave PIX que o bot do WhatsApp manda ao cliente (tela Contas e Financeiro)' },
  // Trocar a chave PIX de uma CONTA da loja (contas.chave_pix e o titular), pela tela
  // Contas ou pela tela Fiados. É a chave que aparece na cobrança do cliente e que o
  // fechamento de caixa lê para saber o que é conta nossa: chave errada manda o dinheiro
  // do cliente para outra pessoa e faz o abatimento do fornecedor não acontecer. Por isso
  // é permissão própria — ter o Financeiro inteiro não dá o direito de trocar a chave.
  { grupo: 'Limites',  key: 'chave_pix', label: 'Trocar a chave PIX da conta', desc: 'Alterar a chave e o titular do PIX nas contas da loja (telas Contas e Fiados)' },
] as const

export type PermissaoKey = typeof TODAS_PERMISSOES[number]['key']

export function temPermissao(permissoes: string[], key: string, isMaster: boolean): boolean {
  if (key === 'master') return isMaster // chave sentinela: só o master (não é permissão de cargo)
  if (isMaster) return true
  return permissoes.includes(key)
}

export function permissaoPorRota(pathname: string): string | string[] | null {
  const match = Object.entries(ROTAS_PERMISSAO)
    .find(([rota]) => pathname === rota || pathname.startsWith(rota + '/'))
  return match?.[1] ?? null
}

// Aceita uma chave OU uma lista (qualquer uma libera). Usado quando um acesso
// específico (ex.: 'fiados') é alternativa ao módulo cheio (ex.: 'financeiro').
export function temAlgumaPermissao(permissoes: string[], keys: string | string[], isMaster: boolean): boolean {
  const arr = Array.isArray(keys) ? keys : [keys]
  return arr.some((k) => temPermissao(permissoes, k, isMaster))
}
