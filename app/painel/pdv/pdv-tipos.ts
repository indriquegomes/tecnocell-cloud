// Tipos do PDV. Extraído de PDVClient.tsx em 29/11/2026 — nenhum comportamento
// mora aqui, só formato de dado. Quem precisa de um destes importa daqui.

import type { PromoInfo } from './page'
import { carregarPedidoAppPDV } from '../pedidos-app/actions'
import type { TipoDescontoItem } from '@/lib/pdv-calculos'

export interface Produto {
  id: string
  nome: string
  preco: number
  preco_custo?: number | null   // usado só pra avisar venda abaixo do custo
  codigo: string | null
  marca: string | null
  categoria: string | null
  descricao: string | null
  imagem_url: string | null
  controla_serie: boolean
  prateleira: string | null
  estoquePorDeposito: Record<string, number>
  promocao_top20?: boolean | null   // peça TOP 20: preço já baixo, sem desconto
}

export interface FormaPagamento {
  id: string
  nome: string
  tipo: string | null
  maquina_id: string | null
  prazo_recebimento: string | null
  loja_id: string | null
}

export interface Maquina {
  id: string
  nome: string
  taxa_debito: number
  taxas_credito: number[]
  max_parcelas: number
  // Cartão de OUTRA bandeira (não Visa/Master): débito e tabela de crédito por
  // parcela. Nulo = a máquina não tem essa taxa e vale a taxa normal.
  taxa_debito_outras?: number | null
  taxas_credito_outras?: number[] | null
  // PIX passado na maquininha (cai na conta da adquirente, não na chave da loja).
  taxa_pix?: number | null
}

export interface Pessoa {
  id: string
  nome: string
  cpf_cnpj?: string | null
  telefone?: string | null
  endereco?: string | null
  bairro?: string | null
  cidade?: string | null
  estado?: string | null
  cep?: string | null
  tabela_preco_id?: string | null
  nao_vender?: boolean | null
  nao_vender_motivo?: string | null
  /** bloqueio de verdade: a venda só sai com a senha de liberação da loja */
  bloqueado_venda?: boolean | null
  aviso_nota?: string | null
}

export interface Deposito {
  id: string
  nome: string
  loja_id: string | null
}

export interface Loja {
  id: string
  nome: string
  razao_social: string | null
  cnpj: string | null
  inscricao_estadual: string | null
  telefone: string | null
  whatsapp: string | null
  cep: string | null
  endereco: string | null
  numero: string | null
  complemento: string | null
  bairro: string | null
  cidade: string | null
  uf: string | null
  deposito_padrao_id: string | null
  tabela_padrao_id: string | null
  exige_senha_desconto: boolean
  logo_url: string | null
  termos_venda: string | null
}

export interface TabelaPreco {
  id: string
  nome: string
  usa_preco_custo: boolean
}

export interface ItemCarrinho {
  produto_id: string
  nome: string
  codigo: string | null
  quantidade: number
  preco_unitario: number   // preço base (tabela/padrão) — promoção entra como desconto
  desconto_tipo: TipoDescontoItem
  desconto_valor: number | null
  estoque_disponivel: number
  promoSel: string         // 'auto' = melhor desconto | '' = sem promoção | <id> = promoção fixa
  serializado?: boolean    // produto controla IMEI/número de série
  series?: string[]        // IMEIs escolhidos (serializado: quantidade = series.length)
  prateleira?: string | null  // gaveta/prateleira onde a peça está guardada
  preco_custo?: number | null // pra avisar quando o item sai abaixo do custo
  avulso?: boolean            // item digitado na hora (encomenda sem cadastro); produto_id é uid falso
  promocao_top20?: boolean    // peça TOP 20: não entra em desconto (aviso no carrinho)
  categoria?: string | null   // categoria do cadastro (tela/película — usado pelo brinde)
  brinde?: boolean            // linha de brinde da campanha: R$ 0,00 autorizado pelo servidor
}

export interface PagamentoItem {
  uid: string
  forma_id: string
  valor: string
  maquina: string   // id da máquina de cartão ('' = nenhuma)
  parcelas: number
  // Cartão de outra bandeira (não Visa/Master): usa a taxa de outras bandeiras da
  // máquina. Marcado pela atendente no próprio pagamento.
  outras?: boolean
}

export type VinculoPedidoApp = { pedidoId: string; unidade: string }
export type PedidoParaPDV = Awaited<ReturnType<typeof carregarPedidoAppPDV>>

export interface Props {
  pedidoEntrada?: VinculoPedidoApp | null
  erroPedidoEntrada?: string | null
  produtos: Produto[]   // dados iniciais do servidor
  formas: FormaPagamento[]
  pessoas: Pessoa[]
  depositos: Deposito[]
  lojas: Loja[]
  /** Todas as lojas ativas do usuário (antes do filtro da loja ativa) — só para nomear
   *  a loja de um rascunho guardado quando ela não é a loja aberta agora. */
  lojasTodas?: { id: string; nome: string }[]
  maquinas: Maquina[]
  tabelas: TabelaPreco[]
  precosPorTabela: Record<string, Record<string, { qtd_min: number; preco: number }[]>>
  /** Tabelas que algum cliente realmente usa — só essas entram no pré-carregamento. */
  tabelasUsadas?: string[]
  promosPorProduto: Record<string, PromoInfo[]>
  seriesPorProduto: Record<string, Record<string, string[]>>  // produto_id → deposito_id → [IMEIs em_estoque]
  depositoInicial?: string   // depósito padrão do usuário (config PDV do perfil)
  /**
   * Pode vender por um depósito que não é o da loja? Só o master.
   * Venda de balcão sai do depósito da loja; peça guardada tem que ser transferida antes
   * (a trava real está no servidor, em lib/pdv-deposito.ts — aqui é só a tela).
   */
  podeTrocarDeposito?: boolean
  bairrosPorLoja?: Record<string, string[]>   // loja_id → bairros que a loja entrega
  horariosEntregas?: Record<string, { semana?: string; sabado?: string }>   // rota → horários (Configurações)
  /** Existe promoção de brinde (película e/ou brinde único) viva hoje? Liga o painel de brinde. */
  brindeCampanha?: boolean
}
