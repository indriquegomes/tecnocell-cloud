# Passagem de turno — TecnoCell

> **Este é o único arquivo de passagem de turno.** Quem começa uma sessão lê este
> arquivo primeiro; quem termina reescreve a seção "Nesta rodada" e mantém o
> histórico (não apague linha: o que fechou vira histórico).
>
> Regras do projeto: `AGENTS.md`. Como o sistema funciona: `docs/mapa/`.

**Última atualização:** 29/12/2026 (tarde) — **baixa errada do PIX do TIAGO CELULARES em
Petrópolis consertada**: o atendente abateu **R$ 51,00** no fiado `#20562` (65,00) e o certo
era **R$ 13,00**. O PIX do cliente hoje é **um só, de R$ 50,00** (14:28, pagador 58.094.713
TIAGO LOPES NEVES): 37,00 foram para o fiado `#21545` (certo) e 13,00 para o `#20562` — 37 +
13 = 50. Feito (`scripts/arquivo/consertar-baixa-51-tiago-20562-29-12.mjs`, backup
`docs/registros-banco/2026-12/backup-baixa-51-tiago-20562-2026-12-29T17-29-34-860Z.json`):
`#20562` voltou a **pendente** com valor_pago 27,00 (14,00 de 22/12 + 13,00 de hoje), histórico
corrigido e **R$ 38,00 em aberto**; o movimento do caixa `4cfcc478` (PIX, Fiado recebido —
TIAGO CELULARES) caiu de 51,00 para **13,00**.

**Histórico:** 29/12/2026 — **bot de Teresópolis fora do ar desde 26/12 12:54**:
o WhatsApp removeu o aparelho do bot (`<conflict type="device_removed">`), a credencial foi
apagada como manda o procedimento e ficou esperando QR até 29/12. Ver a rodada de 29/12/2026
logo abaixo do histórico. No mesmo dia ficou de pé a auditoria das chaves/contas das duas lojas

**Histórico:** 29/12/2026 (manhã) — **auditoria das chaves/contas das duas lojas
(`scripts/arquivo/auditar-chaves-e-contas-29-12.mjs`, só leitura) e todas as telas testadas**
(`e2e/todas-as-telas.spec.ts`, nova: **58 de 58 telas do menu abrem sem erro** em produção, só
GET). Resultado da auditoria: (1) cada loja com a sua chave própria — Petrópolis
`38216415000170` / "38.216.415 JOAO VITOR MAXIMIANO", Teresópolis `69.719.272/0001-42` /
"J V M FRANCA ELETRONICOS"; (2) **nenhuma chave de fornecedor ativo dentro de conta de loja**;
(3) **a rota da conta do PIX por loja** (`forma_conta_loja`, FP003) está certa — desde 17/12 os
lançamentos de PIX de Teresópolis vão para a conta de Teresópolis (antes de 17/12 iam para a de
Petrópolis: 575 lançamentos em dezembro, R$ 50.208,65 — já consertado naquele dia, nada a
fazer); (4) grupos do Telegram certos: Petrópolis `-5388974048`, Teresópolis `-5518480222` (o
grupo `-5455313100`, com 4 comprovantes, não está ligado a loja nenhuma); (5) depósitos e caixa
padrão certos nas duas lojas; (6) `pix_do_dia` por loja: Teresópolis → H2O, Petrópolis → INOVA;
(7) **só 3 lançamentos** de PIX cruzados de loja (conta da outra loja) desde 17/12 e os três são
pagamentos reais (salário do João Vítor Maximiano França, gastos de São Paulo e motoboy Lucas da
Silva Mello). **ATENÇÃO — REGRESSÃO:** durante desta auditoria a conta **Conta Principal
Teresópolis (PagBank)** estava **de novo com a chave do H2O** (`67.262.680/0001-92`, titular
STOR ONE LTDA) — alguém ou algum script a trocou depois do conserto das 08:19, fora do app (a
porteira `lib/chave-conta.ts` recusa isso pela tela). Rodei o conserto de novo
(`consertar-chave-h2o-stor-one-29-12.mjs`, 08:31) e conferi: volou para `69.719.272/0001-42`.
**Quem mexer nesse cadastro, conferir depois.** Pendências anotadas: (a) a pessoa "TECNOCELL
PETROPOLIS" (tipo `ambos`) tem a chave do CNPJ da loja na ficha — hoje não causa abatimento
(`ehContaPropria` olha o documento próprio antes), mas é ficha de fornecedor com identidade de
loja, só com lançamentos antigos de setembro; (b) lançamentos de PIX pagos **sem conta**
(2 de 22/12, 1 de 19/12 de Teresópolis; alguns em Petrópolis) — dinheiro que existe mas não
entra no saldo de conta nenhuma; (c) `formas_pagamento` tem "Pagamento Cartão Crédito"/"Débito"
duplicadas, uma por loja (é o desenho: cada loja tem a sua máquina) e as antigas
"Crédito/Débito PagBank" inativas ainda apontando para a conta de Petrópolis.

**Histórico:** 29/12/2026 (manhã) — **caixa de Teresópolis de 28/12 FECHADO**
(`341f7521`, aberto 28/12 08:01, fechado 29/12 07:17; script
`scripts/arquivo/fechar-caixa-tere-2026-12-28.mjs`, backup
`docs/registros-banco/2026-12/backup-fechar-caixa-tere-28-12-2026-12-29T10-17-13-296Z.json`).
Esperado da gaveta R$ 2.073,00 (200,00 de troco + 700,00 de vendas em dinheiro + 1.173,00 de
fiado recebido em dinheiro), **contado R$ 2.072,00 → falta R$ 1,00** (dentro do limite de
R$ 20,00), gravado na observação do fechamento. PIX do dia: **R$ 7.044,74** em três destinos,
todos conta própria — JOAO VITOR MAXIMIANO FRANCA R$ 4.229,19 (22 comprovantes), STOR ONE LTDA
R$ 2.592,55 (22) e J V M FRANCA ELETRONICOS R$ 165,00 (1); **nada abatido de fornecedor**. O
caixa de Teresópolis de 29/12 ainda não foi aberto. Resumo para o funcionário na área de
trabalho: `resumo-caixa-teresopolis-28-12-2026.txt`. **A chave 67.262.680/0001-92 (STOR ONE
LTDA, Itaú) É DO H2O** — ordem do dono em 29/12/2026 ("essa é a verdade da chave do H2O;
procure por divergências em todo o app e conserte agora"). Consertos feitos
(`scripts/arquivo/consertar-chave-h2o-stor-one-29-12.mjs`, backup
`docs/registros-banco/2026-12/backup-chave-h2o-stor-one-2026-12-29T11-19-06-728Z.json`):
**(1)** as duas contas PagBank estavam com `chave_pix` = 67262680000192 e titular STOR ONE LTDA
(a chave do FORNECEDOR) — devolvidas à chave própria: `24bff81f` → 38216415000170 / "38.216.415
JOAO VITOR MAXIMIANO", `46f729d4` → 69.719.272/0001-42 / "J V M FRANCA ELETRONICOS" (valores
conferidos no backup `backup-pix-stor-one-23-12-...json`); **(2)** os **três fechamentos de
28/12** que trataram a STOR ONE como conta própria e não abateram o H2O foram corrigidos:
Teresópolis `341f7521` **R$ 2.592,55**, Petrópolis `b1b232be` **R$ 2.629,00** e Petrópolis
`9f8014d3` **R$ 695,20** — **R$ 5.916,75 abatidos na dívida do H2O** (notas 178, 175 e 176),
rastro `pix_resolucao` refeito. A ficha do H2O já estava certa (CNPJ/chave 67.262.680/0001-92,
chave `64ee28c7` com favorecido STOR ONE LTDA, banco Itaú, ativa) e é a única pessoa com esse
CNPJ. **Erro meu, corrigido no mesmo minuto** (`scripts/arquivo/corrigir-abatimento-h2o-janela-
29-12.mjs`, backup `backup-corrigir-abatimento-h2o-janela-2026-12-29T11-20-01-385Z.json`):
`resolverPixDoDia(s, lojaId, desde)` **não tem limite de fim** — relendo depois do fechamento
ele puxa também os comprovantes que chegaram depois, e o mesmo comprovante ainda entraria no
fechamento seguinte. O primeiro abatimento saiu R$ 7.333,95; devolvi R$ 1.056,20 na nota 175 e
R$ 361,00 na 176, e as descrições das notas foram corrigidas para o valor certo. **Armadilha
para lembrar:** ao re-rodar o PIX do dia de um caixa JÁ fechado, use o valor do rastro da
época (`caixas.pix_resolucao`), nunca uma nova leitura do `resolverPixDoDia`.

**Histórico:** 29/12/2026 (manhã) — **quitação do fiado #21574 (BRENO EMANOEL
OLIVEIRA, 28/12) consertada: era dinheiro e virou PIX R$ 74,00 + R$ 3,00 de trocos
anteriores abatidos**. O lançamento tinha saído todo em Dinheiro (R$ 77,00) com movimento de
caixa de 77,00 em dinheiro; passou a forma `PIX`, conta `46f729d4` (Conta Principal
Teresópolis), `historico_pagamentos` com `{PIX, 74}` + `{Troco abatido, 3}` e o movimento
virou recebimento **PIX de R$ 74,00**. Script
`scripts/arquivo/consertar-quitacao-21574-breno-28-12.mjs`, backup
`docs/registros-banco/2026-12/backup-quitacao-21574-breno-2026-12-29T09-45-36-242Z.json`.
Depois do conserto o **PIX do dia de Teresópolis fecha em R$ 7.044,74** (79 lançamentos:
R$ 2.416,80 de vendas + R$ 4.627,94 de fiado recebido) e a **gaveta esperada em R$ 2.073,00**
(200,00 de abertura + 700,00 de vendas em dinheiro + 1.173,00 de fiado recebido em dinheiro,
já incluindo o acerto de 159,00 + 3,00 do dia 28/12) — com R$ 2.074,00 contado, sobra R$ 1,00.
**Outro achado (não é dinheiro faltando):** o conferidor continua apontando **1 PIX sem
comprovante — venda #21746 (MIGUEL FERNANDO SILVA PEREIRA, R$ 88,30, 18:49)**, porque o
cliente pagou em dois PIX: há dois comprovantes no dia, **60,30 e 28,00, que somam os 88,30**
e não casam com nenhum lançamento. `pixSemComprovante` (`lib/pix-pendentes.ts`) só casa
comprovante com soma de ITENS (até 3), nunca um item com soma de comprovantes — o inverso.
Fica de dever melhorar isso se o dono quiser. Nenhum outro caso de PIX lançado como dinheiro
foi achado no dia (procurei recebimentos em dinheiro com valor de comprovante sobrando).
**Fica de dever (o mais urgente):** o **caixa de Teresópolis aberto em 28/12 às 08:01
continua ABERTO em 29/12 às 06:47** — a loja precisa fechar o caixa de 28/12 (o sistema já
está avisando "caixa aberto fora de hora").

**Histórico:** 28/12/2026 (fim de tarde) — **sincronizadas as cobranças que o motoboy
Rafael Thomaz De Souza recebeu na rua no sábado 26/12**. Palavras do dono: "Amauri junior
Recebi 224,00 · Center Cell 160,00 · Lucas maia 76,00 · Total 460,00 · Retirei 298,00 pro
pagamento da minha semana · Sobrou pro acerto na loja 192,00" e depois "esse foi o valor pago ao
Rafael das corridas dele, ele recebeu na rua e já retirou o dele e eu abati no sistema, você tem
apenas sincronizar tudo". Feito (`scripts/arquivo/acerto-cobrancas-rua-rafael-28-12.mjs`, backup
e DESFAZER em `docs/registros-banco/2026-12/backup-acerto-cobrancas-rua-2026-12-28T21-34-00-678Z.
json`): baixa em Dinheiro dos três fiados de 26/12 pela RPC `receber_fiado_reais` — **#21315
AMAURI JUNIOR R$ 224,00**, **#21340 CENTER CEL R$ 157,00**, **#21384 LUCAS MAIA R$ 76,00** —
sem movimento de caixa (o dinheiro foi recebido na rua, e o caixa de 26/12 `b5171201` já está
fechado com a contagem dele) e **um recebimento em dinheiro de R$ 159,00** no caixa aberto de
Teresópolis (`341f7521`, aberto 28/12 08:01) como "Acerto do motoboy Rafael Thomaz De Souza —
sobra das cobranças recebidas na rua em 26/12". O pagamento de **R$ 298,00** ao Rafael já estava
lançado desde 27/12 (categoria `motoboy`, Dinheiro, pago, **sem** movimento de caixa — nada
mexido). **Fechado no mesmo dia:** o dono confirmou que o atendente está com **R$ 162,00** — e
a conta fecha exatamente com o que ele havia passado (224,00 + **160,00** + 76,00 = 460,00 −
298,00 = 162,00). A diferença de R$ 3,00 é que o CENTER CEL **pagou R$ 160,00 num fiado de
R$ 157,00**; os R$ 192,00 que ele citou antes eram erro de soma (não falta dinheiro nenhum).
Lançado (`sobra-center-cel-3-reais-28-12.mjs`, backup
`docs/registros-banco/2026-12/backup-sobra-center-cel-3-2026-12-28T22-06-37-122Z.json`) um
recebimento em dinheiro de **R$ 3,00** no caixa aberto de Teresópolis, motivo "Sobra do CENTER
CEL — pagou R$ 160,00 num fiado de R$ 157,00". **Os R$ 162,00 que estão com o atendente agora
são exatamente R$ 159,00 + R$ 3,00**, os dois já dentro do caixa de hoje: valor esperado
R$ 2.150,00 (`calcular_valor_esperado`). Ele guarda na gaveta e entra na contagem do
fechamento; nada de sangria nem PIX. **Fica de dever:** decidir o que fazer com os R$ 3,00 do
CENTER CEL — fica como sobra na loja ou vira crédito/devolução para o cliente.

**Histórico:** 26/12/2026 (tarde) — **as duas vendas que saíram sem os 40% da peça
quebrada foram ajustadas** (Teresópolis). As duas foram fechadas por quem não é master (Marcel
Eduardo De Azevedo Zampini na #21193 e João Vítor Maximiano França na #21282) e a trava de
custo de `finalizarVenda` recusa peça pelo custo ou abaixo dele para não-master — com 40% o
preço fica abaixo do custo nas duas. Feito: **#21282** (SHAKURCELL, FRONTAL IPHONE 14 PRO MAX
PREMIUM OLED DD/AMG, custo 240,00) saiu de R$ 303,00 para **R$ 181,80** (desconto 121,20); o
fiado já estava quitado em PIX hoje (303,00, 12:57, caixa `b5171201`), então o fiado virou
181,80 e a sobra de **R$ 121,20 virou CRÉDITO do cliente** em Teresópolis (movimento de caixa
de 121,20 em PIX no lugar, para o PIX do dia continuar somando os R$ 303,00 que o cliente
mandou). **#21193** (LOJA CAMPISTA (William Fernandes de Moraes ), FRONTAL IPHONE 14 PRO MAX
PREMIUM INCELL JK, custo 145,51) saiu de R$ 199,00 para **R$ 119,40** (desconto 79,60); o
fiado estava pendente, ninguém pagou, então só desceu — sem crédito. `itens_venda` NÃO mudou
(preço cheio, `desconto_item` 0, `total_item` = preço), porque a RPC grava sempre assim e o
desconto mora em `vendas.desconto`. Backup e DESFAZER em
`docs/registros-banco/2026-12/backup-desconto-40-vendas-21282-21193-2026-12-26T17-47-22-157Z.json`.
**Fica de dever:** (1) **o benefício da 2ª peça nunca registrou uso** — `beneficios_segunda_peca.
produto_id` nasceu `uuid` e `produtos.id` é TEXT (id do SIGE): todo insert morria calado
(o PDV chama com `void ... .catch(() => {})`), `beneficioJaUsado` nunca achava uso anterior e
**qualquer cliente podia repetir os 40% sem senha do gerente**. **Consertado no mesmo dia**: o
dono colou a migration `supabase/migrations/2026-12-26-beneficio-segunda-peca-produto-id-texto.
sql` no SQL Editor (coluna agora é TEXT — conferido: filtrar por `produto_id` com o id do SIGE
deixou de dar erro 400) e as duas linhas do benefício passaram a ter o `produto_id` certo
(estavam nulas porque a coluna ainda era uuid); (2) se alguém clicar
**"Desfazer"** no fiado #21282, tem que apagar à mão o movimento de R$ 121,20 e estornar o
crédito de R$ 121,20 — o desfazer só cuida da baixa de 181,80; (3) o total vendido do Z
Report do caixa de 24/12 (já fechado) passa a mostrar R$ 200,80 a menos, porque o Z recalcula
de `vendas.total` (a gaveta não muda: as duas vendas são fiado). Invariantes de banco
conferidas (`npm run verificar:banco`): nenhuma falha nova. As que aparecem são antigas e não
tocam este ajuste — chave Pix repetida em titular diferente, compra de mercadoria sobrando em
"Vendas", valor pago acima do valor (linha de 20/10 da INOVA), pagamento de venda órfão e
comprovante na chave da IG FRANCA (todos em `comprovantes_pix`/`pagamentos_venda`, tabelas que
este ajuste não escreveu).

**Histórico:** 28/12/2026 (tarde) — **"Pedidos que não temos" (demanda do balcão).** Pedido do
dono: na busca do PDV, quando o item não é achado, um botão para anotar "cliente pediu e não
temos"; a anotação vai para uma tela de itens pedidos e não disponíveis. Feito: botão "Cliente
pediu — não temos" na caixa de "Nenhum produto encontrado" e botão "não temos" em cada peça
zerada ("sem estoque"); os dois abrem o modal `app/painel/pdv/pdv-modal-pedido-sem-estoque.tsx`
(nome pré-preenchido, quantidade, observação, cliente do PDV quando houver) que grava em
`pedidos_sem_estoque` via `registrarPedidoSemEstoque` (permissão `pdv`). Tela nova **Estoque →
Pedidos que não temos** (`/painel/estoque/pedidos-sem-estoque`, permissão `estoque`): lista com
filtro de situação (Aguardando/Comprado/Chegou/Descartado) e busca, ações Comprado no
fornecedor / Chegou / Descartar / Reabrir / Excluir. Mesmo item normalizado (`normNome`) +
mesma loja + situação `novo` **não duplica**: soma em `vezes` e `quantidade` e guarda a última
vez e o último cliente que pediu. Migration **`supabase/migrations/2026-12-28-pedidos-sem-estoque.sql`**
(criar tabela, índices, RLS ligada sem policy como trocas/encomendas) — colada pelo dono no SQL
Editor em 28/12/2026 (tabela e 16 colunas conferidas por SQL; sem a tabela a tela mostra o aviso
"rode a migration" e o modal devolve erro amigável). Arquivos: `app/painel/estoque/pedidos-sem-estoque/`
(`page.tsx`, `PedidosSemEstoqueClient.tsx`, `actions.ts`), `app/painel/pdv/pdv-modal-pedido-sem-estoque.tsx`,
`PDVClient.tsx` (botão + estado + modal), `components/Sidebar.tsx` (item no grupo Estoque),
`lib/permissoes.ts` (rota → `estoque`). `tsc` 0, `npm run verificar` 13 passam. No ar desde o
deploy do commit `1d87307d`; e2e novo `e2e/pedidos-sem-estoque.spec.ts` passou em produção
(pediu o item duas vezes → 1 linha com `vezes = 2`, tela Estoque listou; linhas `__QA__` apagadas,
tabela vazia depois). Fica de dever: nada desta feature.

**Histórico:** 28/12/2026 — **aba Trocas destravada (e mais 5 telas com o mesmo defeito).**
Queixa do dono: "todo botão que aperto a tela buga, tenho que atualizar". Reproduzido em produção
com Playwright: o clique em Enviei gravava no banco (trocas.status = enviada, data_envio) mas a
linha continuava "Aberta" — POST da action 200, GET RSC da atualização abortado duas vezes
(net::ERR_ABORTED). Causa: `router.refresh()` era chamado DENTRO do callback do `useTransition`
(`iniciar(async () => { await acao(); router.refresh() })`); no Next 16 isso deixa a transição
pendente e o re-render parado esperando interação — e como todos os botões usam
`disabled={pendente}`, a tela toda travava até o F5. É defeito conhecido (vercel/next.js #86055
e #88767). Correção (padrão de Fiados/Vendas): `useState` de pendente + `await acao()` +
`router.refresh()` FORA de transição. Aplicado em `TrocasClient.tsx` (commit c3d8ef87) e nas
outras 5 telas com o mesmo padrão — Promoções (`TabelasPromo`, `CategoriaPromo`), Tabelas de
Preço (`TabelaDetalheClient`), Pedido (`PedidoDetalheClient`) e Clientes-App
(`ClientesAppClient`) — commit 9a8aa1ab, com a armadilha no AGENTS §9. Verificado em produção
depois do deploy: o mesmo clique passou a atualizar a linha em 1,4 s sem F5; cliques de teste
revertidos (as duas trocas voltaram para `aberta`). Carga da tela medida em 1,1–1,8 s (não era
lentidão). Fica de dever: nada.

**Histórico:** 26/12/2026 (noite) — **o mês 11 foi fechado no app** (por Indrique Gomes
França: caixa final 2.947,30 em Petrópolis e 508,00 em Teresópolis; a observação diz que o
caixa final é o último caixa fechado de novembro). O fechamento congelou o estoque do
MOMENTO do clique (26/12), então o consumido de novembro saiu R$ 329,71 em Petrópolis e
**−R$ 448,00** em Teresópolis, e o de dezembro ficaria zero. **Consertado:** o
`estoque_final` de `fechamento_mes:2026-11` virou o estoque reconstruído do fim de 30/11 —
Petrópolis R$ 258.174,41 (27.848 peças) e Teresópolis R$ 169.642,86 (12.345 peças) — pelo
script novo `scripts/estoque-no-fim-do-mes.mjs` (só lê; com `--gravar` grava e faz backup),
que anda de trás para a frente a partir do estoque de hoje desfazendo movimento, nota,
devolução e venda (venda é `itens_venda`, porque a anterior a 29/11 não tem linha de
histórico). Aferido contra o fechamento oficial de outubro: reconstrói R$ 273.182,20 e
R$ 185.685,06 contra R$ 273.167,10 e R$ 186.427,13 — 0,006% e 0,4%. Consumido de novembro
agora: R$ 14.992,69 (Petrópolis) e R$ 16.784,27 (Teresópolis). Backup do antes em
`docs/registros-banco/2026-11/backup-fechamento_mes-2026-11-antes-estoque-corrigido-2026-12-26T21-24-35-844Z.json`.
**Fica de dever:** o caixa final de novembro digitado (2.947,30 e 508,00) contra R$ 32.163,00
e R$ 27.000,00 de outubro — confirmar com o dono, porque vira a abertura de dezembro.

**Histórico:** 26/12/2026 (manhã) — **trocar o PIX do dia virou permissão própria,
só de master e Gerente**. Ordem do dono: "tira de todos e deixa somente pra gerente e master".
Antes bastava ter o módulo `financeiro` — oito pessoas podiam apontar a chave que o bot do
WhatsApp manda ao cliente. Agora existe a permissão **`pix_do_dia`** no catálogo
(`lib/permissoes.ts`, grupo Limites, "Trocar o PIX do dia"); `salvarPixDoDia` (tela Contas) e
`mandarPixDoDiaParaTitulo` (botão do Financeiro) exigem `requirePermissao('pix_do_dia')`, e
sem ela o cartão e o botão **nem aparecem** na tela. No banco, a permissão foi concedida ao
cargo **Gerente** (backup do antes em
`docs/registros-banco/2026-12/backup-cargo-gerente-antes-pix-do-dia.json`); master passa
sempre. Conferido perfil por perfil: hoje só **Indrique Gomes França** (dono, master) e
**Mariana Vila Real Castelli** (master, cargo Gerente) conseguem trocar. **Quem perdeu o
acesso:** João Vítor Maximiano França (coordenador), Rodrigo Carvalho de Rezende Junior,
Isabella Beatriz Ferreira de Assumpcao, Maria Eduarda Kappler da Silva, Marcel Eduardo De
Azevedo Zampini e Brunna Furtado Gonçalves — se algum deles precisar, é ligar a caixinha
"Trocar o PIX do dia" na tela Usuários. Teste: `test/pix-do-dia-permissao.test.ts`.
**Fica de dever:** o bot de WhatsApp de Petrópolis está **sem sessão desde 26/12 às 06:21**
(horário de Brasília, antes do reinício desta sessão) — precisa escanear o QR em
`bot-whatsapp/data/QR-bot-petropolis.html` com o celular da loja. O de Teresópolis está
conectado.

**Histórico:** 25/12/2026 (manhã) — **o "PIX do dia" ganhou trava de versão**: a
tela manda a versão que estava vendo e, se outra pessoa trocou a chave nesse meio-tempo, o
salvar é **recusado** em vez de desfazer a troca dela calado. Era o defeito da tela parada:
o seletor da tela Contas mantinha a opção velha marcada e um "Salvar" sem trocar nada devolvia
a chave antiga — o cliente passava a receber o PIX da conta errada. A trava vale nos dois
lugares que gravam: seletor de Contas (`salvarPixDoDia`) e botão "PIX do dia para esta conta"
do Financeiro (`mandarPixDoDiaParaTitulo`, que agora também devolve o que estava valendo
antes). Função pura `conflitoPixDoDia` em `lib/pix-do-dia-bot.ts`, teste em
`test/pix-do-dia-versao.test.ts`. O cache do bot do WhatsApp caiu de 60s para **10s**
(`bot-whatsapp/lib/respostas.mjs`) — bots reiniciados nesta sessão (os dois online).

**Histórico:** 25/12/2026 (manhã) — **caixa de 24/12 de Teresópolis fechado com
R$ 2.069,50 e R$ 51,00 de sobra sem registro**. Pedido da loja: notas do TECHWAY #21063
(R$ 66,00) e #20827 (R$ 15,00) quitadas em dinheiro às 12h53 por engano, trocar para PIX.
Feito: os dois fiados, o movimento do caixa e o lançamento passaram de Dinheiro para PIX, com a
conta indo da conta Caixa para a Conta Principal Teresópolis (`46f729d4`) — o PIX do cliente é um
só, R$ 176,00 às 12:54:20 (pagador JAMILSON DE FRANCA SILVA), e os cinco pedaços agora somam
exatamente isso. O caixa `eee5706c` fechou às 08:00 de 25/12 **com o contado (R$ 2.069,50)**,
esperado R$ 2.018,50 → **R$ 51,00 de sobra**, fechado acima do limite de divergência de R$ 20,00
por ordem do dono, com a diferença escrita no `obs_fechamento`. Os R$ 51,00 **não têm registro em
lugar nenhum**: não há venda, pagamento, recebimento, devolução, crédito, encomenda nem OS de
R$ 51,00 no dia 24/12 em Teresópolis, e a gaveta fecha por 200,00 de troco + 92,00 de venda em
dinheiro (#21281, DN CELL) + 1.807,50 de 27 recebimentos de fiado (todos conferidos um a um).
Hipótese mais provável: dinheiro que já sobrava do caixa de 23/12, fechado em 24/12 08:02 com o
**esperado** porque a loja não informou contagem. **Fica de aberto:** (1) o PIX ainda dá R$ 9,00 de
diferença naquele caixa — R$ 41,00 de comprovante apagado da LUANNA MAYARA NOGUEIRA DA SILVA
(10:21) sem lançamento nenhum, menos R$ 32,00 da venda #21256 (GUILHERME PEREIRA DE LIMA, 13:00,
R$ 129,00 = 97,00 fiado + 32,00 PIX) lançado em PIX **sem comprovante no grupo**; (2) o fechamento
**abateu R$ 895,00 da dívida do H2O** (10 comprovantes da chave 67.262.680/0001-92, agora conta da
H2O por ordem do dono; os outros R$ 1.102,00 em 8 comprovantes são da conta da loja) — desfazer se
o dono não quiser o abatimento. Script:
`scripts/arquivo/consertar-techway-e-fechar-tere-24-12.mjs`, backup em
`docs/registros-banco/2026-12/backup-techway-fechar-tere-24-12-2026-12-25T11-00-37-347Z.json`.

**Histórico:** 24/12/2026 (tarde) — **a chave 67.262.680/0001-92 (STOR ONE LTDA) é da
H2O**. Ordem do dono: "a única verdade é que essa conta é da H2O, conserta qualquer coisa que
não seja isso". Desfeito o conserto da manhã que tirava o CNPJ/chave da ficha do H2O: a ficha
`698ca68b` voltou com `cpf_cnpj` e `chave_pix` = 67.262.680/0001-92, a chave `64ee28c7` voltou a
ficar **ativa** e a conta `f20124d6` ("STOR ONE LTDA — chave antiga (PIX de cliente)", criada de
manhã em Petrópolis) foi **apagada** — ninguém a usava (zero lançamentos, zero movimento, zero
PIX do dia). Backup do antes:
`docs/registros-banco/2026-12/backup-stor-one-e-h2o-antes-de-restaurar-2026-12-24.json`.
Conferido com `scripts/checa-pix-destinos.ts`: os comprovantes da STOR ONE voltaram a sair como
**fornecedor H2O** (R$ 751,00 em Teresópolis e R$ 255,00 em Petrópolis no caixa de 23/12) e o
H2O voltou a aparecer no "PIX do dia" das duas lojas. **Fica de dever:** esses R$ 1.006,00 foram
"direto ao fornecedor" e os fechamentos de 23/12 não abateram nada da dívida do H2O — o dono
precisa autorizar o abatimento. Além disso, o cadastro de contas ganhou porteira
(`lib/chave-conta.ts`): chave de fornecedor **ativo** não entra em conta da loja; compara só
letras e dígitos, porque a mesma chave vive em formatos diferentes (com e sem pontuação).

**Histórico:** 24/12/2026 (tarde) — **quitação do ITOOLS CENTRO saiu de cartão para PIX**
(caixa de Petrópolis `55c64036`, aberto 24/12 08:53): os fiados #21158 (R$ 87,00) e #21161
(R$ 71,00) foram quitados às 09:26:45 como "Pagamento Cartão Crédito" e o cliente pagou em PIX
(comprovante de R$ 158,00 às 09:27:23, pagador ITOOLS). Movimentos do caixa e lançamentos
passaram para PIX, com a conta trocada de Cartão Petrópolis (Stone) para a Conta Principal
Petrópolis (PagBank). Era por isso que não apareciam no F9 (estão pagos) nem no PIX do dia.

**Histórico:** 24/12/2026 (manhã) — **os dois caixas de 23/12 fechados**:
Teresópolis em 24/12 08:02 com R$ 1.756,00 e Petrópolis em 24/12 08:41 com R$ 2.576,63 (os dois
com o esperado da gaveta, a loja não informou contagem diferente). Teresópolis: venda #21039
(R$ 98,00) cancelada por duplicidade e **PIX do dia consertado** (a chave da STOR ONE não estava
em conta nenhuma e a ficha do H2O estava com esse CNPJ — o fechamento ia abater R$ 751,00 do H2O).
Petrópolis: comprovante de R$ 353,00 lido com dois IDs (contava duas vezes), venda #21080 de
254,00 → 229,00, #20982 que era PIX e estava em vale-crédito (crédito do IGOR PAULINO ROCHA
restituído: R$ 11,00 → R$ 66,00) e #21129 de 12,50 → 12,90. Sobrou **R$ 66,00** de PIX lançado
sem comprovante: a venda #20978 (bateria do IGOR, devolvida com crédito de R$ 66,00). Ver as duas
rodadas de 24/12/2026 logo abaixo.

**Histórico:** 23/12/2026 — **bot de Teresópolis no ar e a queda de 50 em 50 min
resolvida** (causa: o Baileys 6.7.24 não confirmava o stanza `<status>`; subiu para 7.3.0).

**Histórico:** 21/12/2026 (manhã) — **PIX do caixa de Teresópolis 19/12 fechado**
(caixa `4ff768a1`, ainda aberto desde 19/12 08:05). Aplicado com autorização do dono:
15 baixas da LOJA CAMPISTA (WILLIAM FERNANDES DE MORAES) de R$ 1.300,00 passaram de
Dinheiro para PIX; o recebimento de R$ 14,00 do PONTO DIGITAL passou de PIX para Dinheiro
(ele não pagou em PIX); R$ 65,00 do NATHAN DELTA baixados em PIX nos fiados mais antigos em
aberto (#18106 R$ 4,00, #19578 R$ 49,63, #19611 R$ 11,37). O comprovante de R$ 232,00 do
PH CELL é um Pix de 18/12 já baixado em 18/12 (#19943 214,00 + #19374 14,00 + #19305 4,00).
Ficou: PIX lançado R$ 7.633,00 contra R$ 7.865,00 de comprovantes, sobra de R$ 232,00 que é
exatamente esse comprovante de outro dia. Gaveta esperada R$ 3.048,00 → R$ 1.762,00.
**Para não repetir o erro no PIX, duas correções de tela:** (1) o quadro "PIX do dia" somava
só o PIX das vendas e escondia o fiado recebido em PIX — `pixDosClientesNoTurno`
(`lib/pix-pendentes.ts`); (2) comprovante de Pix de OUTRO dia repassado no grupo agora passou
a ser contado à parte (`outroDia`/`valorOutroDia` em `separarComprovantes`) e a sobra que cabe
inteira nele virou conferência em vez de erro. Testes em `test/pix-conciliacao.test.ts` e
`test/pix-destinos.test.ts`; regra escrita em `docs/mapa/contas-e-pix.md`.

**Histórico do mesmo dia (Teresópolis 19/12 conferido no começo da manhã):**
o quadro "PIX do dia" comparava os comprovantes só com o PIX das vendas (R$ 934,00) e
escondia o fiado recebido em PIX (R$ 5.196,00) — corrigido, agora mostra R$ 6.130,00. A
diferença real é R$ 1.583,00 de comprovante a mais, explicada: R$ 1.300,00 de WILLIAM
FERNANDES DE MORAES (LOJA CAMPISTA), R$ 232,00 de Paulo Henrique da Silva Machado (PH CELL,
comprovante apagado), R$ 65,00 de NATHAN DELTA e −R$ 14,00 de PONTO DIGITAL sem comprovante.
Os três primeiros esperam o dono dizer quais fiados foram quitados. Quatro baixas de fiado lançadas em PIX que
foram recebidas em dinheiro no caixa aberto de Petrópolis (DENER PEDREIRA DE AMORIM ALMEIDA
R$ 110,00 em três fiados e BRUNA ALVES R$ 82,00): movimentos passaram para Dinheiro, gaveta
esperada de R$ 1.173,50 para R$ 1.365,50. Ficou R$ 3,00 em aberto no fiado #20265, esperando
o dono. **Foco em dezembro, por ordem do dono: mês passado (set/out e novembro) não se mexe
mais.** As duas conferências de banco rodaram: depois das correções de hoje o qa-invariantes
está em **48 OK / 1 falha**, e a falha é de novembro (11 pagamentos de venda órfãos de 29/11,
R$ 297,00) — dezembro fechou as invariantes sem falha nenhuma. qa-ligacoes: 34 OK / 1 falha
(as duas notas vazias 153 e 158, de 10/12) + 4 avisos. Arrumação de cadastro: fichas
duplicadas vazias apagadas, "h20" juntado no
H2O, dívida fantasma de R$ 615,90 cancelada, aluguel do Edson Canedo ligado à ficha, tipo da
chave de nome do ARNALDO RIBEIRO TAVARES FILHO preenchido.

## Rodada de 29/12/2026 — bot de Teresópolis calado desde 26/12: o WhatsApp removeu o aparelho

Relato do dono: o bot respondeu bem de 23/12 a 26/12, no domingo não respondeu (certo, a loja
não abre) e na segunda também não. **Causa:** às **26/12 12:54** (15:54 UTC) o WhatsApp mandou
`<stream:error><conflict type="device_removed"/></stream:error>` — o aparelho do bot foi
removido da lista de aparelhos conectados do celular. O log interno do Baileys
(`bot-whatsapp/data/baileys_teresopolis.log`) guarda o nó exato; o mesmo já tinha acontecido em
24/12 08:17. A credencial ficou morta e foi apagada, como manda o procedimento, e o bot passou a
esperar QR (160 tentativas de pareamento até 29/12 de manhã).

**O que o bot fez de certo no período:** respostas por dia (UTC) 21/12: 8, 23/12: **82**, 24/12:
**48**, 25/12 (Natal): 6, 26/12: **47**. Última resposta às 26/12 12:51, três minutos antes de o
aparelho ser removido. E **zero queda de 50 min** desde a subida para o Baileys 7.3.0 — o
conserto de 23/12 se sustentou a semana inteira (quedas registradas no período são só 408 de QR
e um 428 de conexão terminada, que reconecta sozinho).

**Bug achado no conserto de 24/12 e corrigido agora:** o Baileys 7 entrega em `error.data` o nó
FILHO do `stream:error` (o próprio `<conflict type="..."/>`), não o nó pai. A checagem que eu
tinha escrito olhava `content` do nó pai, então nunca achava nada e **todo** 401 caía no caminho
de apagar credencial — o mesmo que o conserto queria evitar. Agora o bot lê o `conflict` e o
`type`: `device_removed` = vínculo desfeito (apaga e pede QR, com alerta dizendo que o aparelho
foi removido no celular); outros conflitos reconectam com a mesma credencial e só apagam depois
de 3 em 10 minutos.

**QR pela internet (feito no mesmo dia).** O dono não estava na loja e perguntou se dava para
mandar o QR por WhatsApp: dá, mas cada código vale ~20 s e o print quase nunca chega a tempo.
Solução: o bot publica o PNG do QR no bucket público `bot-qr` do Supabase, em caminho com
segredo (`qr-<loja>-<segredo>.png`, guardado em `bot-whatsapp/data/qr_publico_<loja>.txt`), e a
rota pública **`/api/bot/qr?loja=<loja>&s=<segredo>`** monta a página que mostra o código sempre
novo, atualizando a cada 3 s. Publicar HTML direto no bucket não serve — o Supabase entrega
como texto puro (`content-type: text/plain`), por isso a página mora no app. Conferido no ar:
página responde 200 em `tecnocell-cloud.vercel.app` e o PNG muda a cada QR novo. Também criei
na área de trabalho o atalho `Abrir QR do bot WhatsApp.bat`, que abre a página local para quem
estiver no PC da loja.

**Fica de dever:** o bot ficou três dias fora do ar e ninguém soube — o único aviso é um arquivo
de texto na pasta (`ALERTA-<loja>.txt`) e a página do QR. Avisar o dono na hora (Telegram, que o
projeto já usa) é o que evita perder um fim de semana inteiro; espera decisão dele.

## Rodada de 24/12/2026 (tarde) — ITOOLS CENTRO: quitação em PIX lançada como cartão

Pedido do dono: "o sistema está dando um erro da venda do ITOOLS, quitamos, não tá no F9 mas não
tá constando nos lançamentos no PIX". O ITOOLS CENTRO (`6525a15e`, cliente) tinha dois fiados
abertos, #21158 R$ 87,00 e #21161 R$ 71,00 (total R$ 158,00, Petrópolis). Às **09:26:45 de
24/12** os dois foram quitados com a forma **"Pagamento Cartão Crédito"**; o cliente pagou em PIX
— comprovante de R$ 158,00 às **09:27:23** no grupo de Petrópolis, pagador ITOOLS (o reenvio das
11:13:55 está `apagado`, mesmo ID de transação, então não soma duas vezes). Por isso os dois não
apareciam no F9 (o F9 lista só pendente) nem no PIX do dia: foram para a linha de cartão, e o
caixa somava R$ 158,00 de cartão que nunca passou na maquininha.

`scripts/arquivo/consertar-fiado-itools-24-12.mjs --aplicar` (backup
`docs/registros-banco/2026-12/backup-fiado-itools-24-12-2026-12-24T16-08-26-267Z.json`): os dois
movimentos do caixa `55c64036` (`3c2faf43` R$ 71,00 e `f6c57706` R$ 87,00) passaram para **PIX**;
os dois lançamentos (`94d63565` e `ead200ce`) ficaram com `forma_pagamento`/histórico em PIX e a
`conta_id` saiu de Cartão Petrópolis (Stone) `bf56901a` para a Conta Principal Petrópolis
(PagBank) `24bff81f`, como nas outras baixas em PIX. No caixa o PIX sobe R$ 158,00 e o cartão
cai R$ 158,00; a gaveta não muda. Explicação na área de trabalho:
`explicacao-fiado-itools-24-12-2026.txt`.

**Ficou de olho:** às 13:08 a conferência do PIX do caixa `55c64036` estava com R$ 445,98 de PIX
lançado sem comprovante (o dia está aberto) — não é o ITOOLS, que ficou certo depois do conserto.

### Continuação — 24/12 (08:43): Petrópolis ajustado e caixa fechado

Ordem do dono: "o de pet pode fazer as alterações". `scripts/arquivo/ajustar-venda-21129-e-fechar-pet-23-12.mjs
--aplicar` (backup `docs/registros-banco/2026-12/backup-fechar-caixa-pet-23-12-2026-12-24T11-41-45-301Z.json`)
e `scripts/arquivo/abater-zl-141-50-23-12.mjs` (backup
`docs/registros-banco/2026-12/backup-abater-zl-141-50-2026-12-24T11-42-21-893Z.json`):

- **Venda #21129 (VITOR HUGO DE JESUS, carregador A'Gold)** passou de R$ 12,50 para **R$ 12,90**
  (comprovante das 18:09 é de 12,90, pagador VITOR HUGO DE JESUS BRITES) — era o R$ 0,40.
- **Caixa `b748c1d0` fechado em 24/12 08:41 com R$ 2.576,63** (esperado do RPC, divergência
  zero, sem retirada sem destino). PIX do dia: JOAO VITOR MAXIMIANO FRANCA R$ 5.216,75 (52) e
  STOR ONE LTDA R$ 255,00 (3) como conta própria, e **ZL R$ 141,50** (1 comprovante — JOSE A. R.
  P. pagou na chave da FERNANDES D. S. R. C. S. L., doc 17.966.582/0001-68, 12:48).
- **BUG ACHADO E CORRIGIDO no abatimento automático**: o fechamento não abateu os R$ 141,50 da ZL
  porque a conta de "o que este caixa já abateu" olhava só o relógio (`data >= aberto_em`), e o
  abatimento do fechamento de **Teresópolis** (23/12 11:23 UTC, ZL R$ 366,00 + crédito R$ 1.125,00)
  caiu dentro da janela de Petrópolis e passou por "desta sessão". `abaterNaDivida`
  (`lib/abater-divida.ts`) agora grava `caixa_id` no histórico e `baixarPixDoDiaAutomatico`
  (`app/painel/pdv/operacao/actions.ts`) filtra pelo carimbo do caixa, com a data só como
  reserva para o que foi gravado antes. Os R$ 141,50 foram abatidos na mão: **NOTA 156 da ZL de
  R$ 225,00 para R$ 83,50**.
- Conferência final do PIX de Petrópolis: lançado **R$ 5.679,25** (72) contra **R$ 5.613,25**
  (56 comprovantes) — **R$ 66,00 de PIX sem comprovante**, que é a **venda #20978** (bateria
  Motorola G73 do IGOR PAULINO ROCHA, 12:50, devolvida às 12:52 com crédito de R$ 66,00). Não foi
  mexido: é crédito de cliente. Espera a loja dizer se houve pagamento (pedir o comprovante) ou
  se o crédito não devia existir.
- Explicação atualizada na área de trabalho: `explicacao-pix-petropolis-23-12-2026.txt`.

## Rodada de 24/12/2026 (manhã) — PIX do caixa de Petrópolis de 23/12: comprovante lido errado, #21080 e o crédito do IGOR

A loja de Petrópolis mandou dois recados: (1) "PIX de 35,6 / 25,00 é da venda do JOHNNI LEVI
SOUZA RODRIGUES DOS SANTOS — a venda foi quitada como 254,00 mas era para ser 229,00, número
21080"; (2) "os outros 11 eu não consegui achar o erro, como resolver?". Caixa `b748c1d0`
(aberto 23/12 07:56, **continua aberto**).

Conferência achada: PIX lançado R$ 5.597,85 contra R$ 5.915,25 de comprovantes (56) — sobrava
R$ 317,40. Três causas, todas corrigidas
(`scripts/arquivo/consertar-pix-pet-23-12.mjs --aplicar`, backup
`docs/registros-banco/2026-12/backup-pix-pet-23-12-2026-12-24T11-19-51-023Z.json`):

1. **R$ 353,00 contado duas vezes** — o mesmo PIX do `67.092.933 K. S. P.` foi lido com dois
   IDs: `...Ur9l5Wl71n` (L minúsculo, 08:03) e `...Ur9l5WI71n` (08:07 e 08:13). O dedup por ID
   não pegou o primeiro. ID da linha das 08:03 corrigido para o certo.
2. **Venda #21080 (JOHNNI)** — lançada 254,00 em PIX e o comprovante é de R$ 229,00 (16:43).
   Total, item (`de0159e8`), pagamento e recebível passaram para 229,00 (25,00 fora do PIX).
3. **Venda #20982 (IGOR PAULINO ROCHA, frontal Redmi 9T R$ 55,00)** — foi quitada em
   **vale-crédito**, usando 55,00 do crédito de 66,00 que ele ganhou devolvendo a bateria
   (#20978, R$ 66,00, devolução `22fa42ea` às 12:52), mas o cliente pagou os 55,00 por PIX às
   12:53 (comprovante) e esse PIX não tinha lançamento. Pagamento passou para PIX, o uso do
   crédito (`807b5f9e`) foi apagado e o lançamento "Vale crédito usado" (`c93dc362`) também —
   saldo do IGOR de R$ 11,00 para **R$ 66,00**. **Os "outros 11" eram esse saldo** (66 − 55).

Depois dos três consertos: PIX lançado **R$ 5.627,85** contra **R$ 5.562,25** (55 comprovantes)
— **R$ 65,60 de comprovante a menos**, que é:
- R$ 66,00 da **venda #20978** (bateria Motorola G73 XT2237-2, 12:50, PIX) **sem comprovante no
  grupo** — a bateria foi devolvida às 12:52 e virou crédito; se o cliente pagou, falta pedir o
  comprovante; se não pagou, a venda está com a forma errada;
- +R$ 0,40 do comprovante de R$ 12,90 (VITOR HUGO DE JESUS BRITES, 18:09) contra a venda #21129
  de R$ 12,50 (VITOR HUGO DE JESUS, 18:10) — confirmar o preço com a loja.

Observação: na janela desse caixa entram 10 comprovantes de outro dia (R$ 1.718,50) — PIX de
22/12 reenviados dia 23 cedo e PIX de 23/12 com comprovante chegando dia 24 cedo — e 10
reenvios repetidos (R$ 1.738,00). Explicação na área de trabalho:
`explicacao-pix-petropolis-23-12-2026.txt`.

## Rodada de 24/12/2026 (manhã) — caixa de Teresópolis de 23/12: venda duplicada, PIX da STOR ONE e fechamento

Pedidos do dono (mensagens de 23/12 à noite): cancelar a nota **#21039** de R$ 98,00 (venda em
duplicidade, PIX baixado indevidamente) e estornar no caixa; ver o **PIX de R$ 50,00** apagado
do Telegram que ficou como duplicado; "conserte e fecha o cx e manda a explicação pra área".

**Venda #21039 cancelada** (`scripts/arquivo/cancelar-venda-21039-23-12.mjs`, backup
`docs/registros-banco/2026-12/backup-cancelar-venda-21039-23-12-2026-12-24T11-00-02-041Z.json`):
o MOHAMED KHAYRAN já tinha as duas peças no fiado — #20980 frontal Xiaomi Note 7 R$ 67,00
(12:51) e #21012 tampa Xiaomi Note 7 R$ 31,00 (13:48) — e às 14:38 a loja lançou as mesmas duas
na #21039 em PIX (o comprovante de R$ 98,00 do MOHAMED é das 13:41:56, reenviado 14:39:26 como
`duplicado`). `cancelar_venda`: 2 peças de volta ao estoque, recebível "Venda #21039" apagado e o
PIX de R$ 98,00 sai do caixa (venda cancelada não conta). **Os dois fiados do MOHAMED continuam
em aberto (R$ 98,00)** — se o PIX de R$ 98,00 era para quitá-los, falta a baixa; espera o dono.

**PIX de R$ 50,00 (BIANCA JULIA DA SILVA FREITAS)**: é um PIX de 22/12 08:59 na STOR ONE, com
três linhas em `comprovantes_pix` — 22/12 09:00 `extraido` (contado no fechamento de 22/12),
23/12 09:48 `apagado` e 23/12 19:40 `duplicado`. O caixa de 23/12 conta o das 09:48 (apagado
continua valendo pela régua), então **os R$ 50,00 já somavam no caixa de hoje**; o aviso de
"duplicado" é o reenvio das 19:40. Fica registrado que o mesmo PIX também entrou no fechamento de
22/12 (que teve R$ 55,00 de comprovante a mais).

**PIX do dia consertado antes de fechar** (`scripts/arquivo/consertar-pix-stor-one-23-12.mjs`,
backup `docs/registros-banco/2026-12/backup-pix-stor-one-23-12-2026-12-24T11-01-58-852Z.json`):
com a mudança da rodada de 23/12 (contas com as chaves das lojas, 38.216.415/0001-70 e
69.719.272/0001-42), a chave da **STOR ONE LTDA (67.262.680/0001-92)** — que é onde os clientes
pagam — não estava em conta nenhuma e a **ficha do H2O estava com esse CNPJ e essa chave**
(`pessoas.cpf_cnpj/chave_pix` + chave `64ee28c7` com favorecido STOR ONE LTDA). Resultado: o
`resolverPixDoDia` classificava os comprovantes da STOR ONE como **fornecedor H2O** e o
fechamento ia abater **R$ 751,00** da dívida do H2O com dinheiro nosso. Conserto: tirei
CNPJ/chave do H2O (chave desligada) e cadastrei a chave da STOR ONE numa conta **desativada**
(`STOR ONE LTDA — chave antiga (PIX de cliente)`), então `docsProprios` volta a reconhecê-la sem
mexer na chave que o bot usa hoje. Conferido: PIX do dia todo em conta própria (J V M FRANCA
ELETRONICOS R$ 3.204,50 / 24 comprovantes e STOR ONE R$ 751,00 / 5), nada abatido.

**Caixa fechado** (`scripts/arquivo/fechar-caixa-tere-2026-12-23.mjs`, backup
`docs/registros-banco/2026-12/backup-fechar-caixa-tere-23-12-2026-12-24T11-02-45-455Z.json`):
caixa `2d453c60` (aberto 23/12 08:30) fechado em **24/12 08:02 com R$ 1.756,00** — esperado do
RPC (troco 200,00 + vendas em dinheiro 247,00 + fiado recebido em dinheiro 1.309,00, sem
retiradas), divergência zero, sem retirada sem destino. PIX do dia: R$ 3.953,50 lançado (1.345,00
vendas + 2.608,50 fiado) contra R$ 3.955,50 de comprovantes (29) — **R$ 2,00 de comprovante a
mais**; 2 reenvios repetidos (R$ 148,00) e 1 comprovante de outro dia (os R$ 50,00).
Teresópolis ficou **sem caixa aberto**. Explicação na área de trabalho:
`explicacao-caixa-teresopolis-23-12-2026.txt`.

Fica de dever: dose dos R$ 17.851,41 abatidos em nome do H2O em dezembro (rodada de 23/12)
e a decisão sobre a ficha do H2O (agora sem CNPJ/chave).

## Rodada de 23/12/2026 — bot de WhatsApp de Teresópolis: volta ao ar e a queda de 50 min resolvida

Ordem do dono: "esquece petrópolis, o foco agora somente tere até consertar todos erros".
O bot de Petrópolis (`tecnocell-bot`) foi **parado** de propósito (estava online sem sessão,
gerando QR à toa). O vigia não religa app parado.

**Sessão.** A sessão de Teresópolis foi pareada com o número certo (`5521977140068`) em
23/12 13:16 UTC. Antes disso o bot ficou um dia em laço de QR porque a credencial gravada era
do número errado (`5524999619782`): a gravação de credenciais em fila reescrevia o
`creds.json` do número errado depois de a credencial ter sido apagada, ressuscitando o número
errado a cada reconexão. Correção em `bot-whatsapp/atendimento.mjs`: a checagem passou a ser
pelo `me.id` do próprio creds em memória (não por flag, que era zerada no fechamento), e
número errado não grava.

**Causa raiz da queda de 50 em 50 min (resolvida).** Diagnóstico novo (ver abaixo) gravou a
queda de 23/12 14:09:19 UTC: `codigo 500`, `Stream Errored (ack)`, `durouSeg 3001` — 50 min e
1 s depois de conectar, com 241 mensagens lidas, 8 respostas e nenhuma falha de decriptação.
É bug conhecido do `@whiskeysockets/baileys` 6.7.24: ele nunca confirma (ack) o stanza
`<status>` que o WhatsApp manda, e sem a confirmação o servidor para de entregar e derruba o
stream. Conserto no 7.x (`CB:status` em `messages-recv`). Biblioteca subiu de 6.7.24 para
**7.3.0** (`package.json`, `package-lock.json`), saiu a opção `printQRInTerminal` (não existe
mais) em `atendimento.mjs` e `sessao.mjs`, e a sessão existente continuou valendo — não pediu
QR novo. Referências: issue 2858 e PR 2883 do repositório WhiskeySockets/Baileys.

**Diagnóstico que permitiu achar a causa.** Cada fechamento agora grava código, motivo
legível, tipo, mensagem, payload, duração da sessão, mensagens lidas, respostas enviadas, há
quanto tempo foi o último envio, falhas de decriptação nos últimos 10 min e memória — no log e
em `bot-whatsapp/data/quedas_<loja>.jsonl`. O log interno do Baileys, que era mudo
(`pino` em `silent`), agora vai para `bot-whatsapp/data/baileys_<loja>.log`.

**PIX.** Bot mandava o PIX do H2O (67.262.680/0001-92, STOR ONE LTDA) porque a conta
"Conta Principal Teresópolis (PagBank)" (`46f729d4`) estava com a chave do H2O, e o PIX do dia
apontava para essa conta com o rótulo antigo. Corrigido com autorização do dono: chave
`69.719.272/0001-42` e titular `J V M FRANCA ELETRONICOS` na conta, e o rótulo do
`pix_do_dia:<loja>` acertado. Backup do antes em
`docs/registros-banco/2026-12/conta-teresopolis-chave-pix-antes.json`. Para conferir a qualquer
hora: `node scripts/ver-pix-do-dia.mjs teresopolis` (só lê).

**Respostas.** O bot entende mais jeitos de perguntar entrega e horário:
"vocês vão passar hoje?", "meu pedido chega hoje?", "abre no domingo?", "domingo abre?",
"vocês atendem hoje?", "tão atendendo?", "aberto agora?", "abrem as 8?", "posso retirar hoje?".
Testes novos em `bot-whatsapp/lib/respostas.test.mjs` (20 no total) garantem também que
assunto de produto continua em silêncio.

**Confirmado às 12:11 de 23/12 (15:11 UTC):** a conexão aberta às 14:14:17 UTC passou de 56
minutos sem uma única queda — recebendo mensagem e respondendo (10 respostas no período). O
último registro de queda em `quedas_teresopolis.jsonl` continua sendo o de 14:09:19 UTC, de
antes do upgrade. A queda de 50 em 50 min morreu.

Fica de dever: registrar a queda de 21/12 (sessão fora de sincronia depois de um 500).

## Rodada de 22/12/2026 — venda #20802 saiu do PIX e voltou para fiado (JR SMART, Petrópolis)

Pedido do dono: "em petrópolis quitamos uma nota por engano, na verdade era para ser tirada
como crédito loja e não PIX. Essa venda ainda não foi paga, aí ela precisa estar aberta no
sistema — venda 20802, cliente JR SMART". Venda `a81b6220` (#20802, R$ 50,00, 22/12 16:00,
caixa de Petrópolis `768bca2a`) estava com o pagamento em PIX e o a receber `74182b1b`
("Venda #20802") pago. **Não existe comprovante de R$ 50,00 no grupo de Petrópolis em 22/12**
— confirma que não houve PIX.

`scripts/arquivo/trocar-venda-20802-pix-para-fiado.mjs --aplicar` (backup
`docs/registros-banco/2026-12/backup-venda-20802-pix-para-fiado-2026-12-22T19-34-40-548Z.json`):
`pagamentos_venda` foi de `FP003`/`pago` para `63de417be94e938cc171c865` (Crédito Loja (Fiado))
/`pendente`, e o lançamento virou "A Receber — Fiado #20802" (pendente, `valor_pago` 0, sem
`data_pagamento`, categoria "Fiado (a receber)", `pessoa_id` do JONATHAN MEDEIROS DA ROCHA
SANTOS (JR SMART) `64274bbe`). No caixa de Petrópolis o PIX lançado cai R$ 50,00 e o fiado
sobe R$ 50,00; nenhum movimento de caixa foi tocado (venda em PIX não gera movimento).
Fiados em aberto do cliente agora: 20802 R$ 50,00, 20793 R$ 166,00, 20762 R$ 49,00, 20683
R$ 87,00, 20406 R$ 179,00, 20399 R$ 170,00 e 20112 R$ 24,40. Explicação na área de trabalho:
`explicacao-venda-20802-jr-smart-petropolis-22-12-2026.txt`.

## Rodada de 22/12/2026 — baixa a mais de R$ 10,00 no fiado #20428 (CLEITON ZIMBRAO, Petrópolis)

Pedido do dono: "em petrópolis quitamos 10 reais a mais no pix na venda do cliente cleiton
zimbrao (...) dessa nota, quite apenas 62,00 e nao 72,00". O comprovante no grupo de
Petrópolis é de **R$ 62,00** às 09:54:02 (pagador Cleiton Zimbrão Medeiros Ignácio) e a baixa
foi lançada às 09:54:12 em PIX de **R$ 72,00** no fiado `d8a49020` (#20428, venda `ea73939e`,
R$ 112,00, caixa de Petrópolis `768bca2a`).

`scripts/arquivo/ajustar-fiado-20428-cleiton-22-12.mjs --aplicar` (backup
`docs/registros-banco/2026-12/backup-fiado-20428-cleiton-22-12-2026-12-22T15-06-46-796Z.json`):
baixa e movimento `fdc0b579` passaram de R$ 72,00 para **R$ 62,00**; o fiado ficou com
**R$ 50,00 em aberto** (venda 112,00 − 62,00). PIX lançado do caixa de Petrópolis cai R$ 10,00;
gaveta esperada não muda (R$ 1.035,00; PIX não mexe em dinheiro). A outra venda do cliente
(fiado #20426, R$ 157,00, baixa no caixa de Teresópolis `0e33a749`) não foi tocada.
Explicação na área de trabalho: `explicacao-fiado-20428-cleiton-petropolis-22-12-2026.txt`.

## Rodada de 21/12/2026 — venda #20463 cancelada (Teresópolis, duplicada no PIX)

Pedido do dono: "20463 - cancelar essa venda no pix, foi lançada 2 vezes (12:22 ADRIANO SILVA
DE SIQUEIRA)". O cliente pagou **um** PIX de R$ 15,00 às 12:21:57 (comprovante
`E22896431202612211517F28f6a3d8c4`) e a loja lançou duas vendas do mesmo item (placa conector
Motorola G10 XT2127/G20 XT2128-1): **#20463** às 12:22 e **#20496** às 13:29 — o comprovante
das 13:30 é reenvio do mesmo ID e o bot marcou `duplicado`.

`scripts/arquivo/cancelar-venda-20463-21-12.mjs --aplicar` (backup
`docs/registros-banco/2026-12/backup-cancelar-venda-20463-21-12-2026-12-21T17-34-00-057Z.json`):
`cancelar_venda` em #20463 — estoque devolvido (o depósito de Teresópolis voltou de 0 para 1),
recebível de R$ 15,00 da venda apagado, venda `cancelada` com observação. #20496 segue
concluída. Caixa aberto de Teresópolis `9594cd0c` (aberto 21/12 09:08) — venda em PIX não gera
movimento de caixa, nada apagado em `movimentos_caixa`. Explicação na área de trabalho:
`explicacao-venda-20463-teresopolis-21-12-2026.txt`.

## Rodada de 19/12/2026 (tarde) — conferência do PIX do caixa de Teresópolis (dia 19)

Caixa `4ff768a1` (Teresópolis, aberto 08:05, ainda aberto). Números reais do dia:

- PIX lançado no caixa: **R$ 934,00** de vendas (13 vendas) + **R$ 5.196,00** de fiado
  recebido em PIX (62 recebimentos) = **R$ 6.130,00**.
- Comprovantes válidos no grupo de Teresópolis desde a abertura: **R$ 7.713,00** (33 — os
  reenvios de 373,00 e 4,00 com o mesmo ID de transação e o `duplicado` de 373,00 ficam
  fora; 2 comprovantes `apagado` entram, como a régua manda).
- Diferença: **R$ 1.583,00 de comprovante a mais**, explicada ao centavo:
  1. **R$ 1.300,00** de WILLIAM FERNANDES DE MORAES (LOJA CAMPISTA `63fdeca9`) às 14:35 —
     comprovante válido e nada lançado: nenhuma venda, fiado baixado ou recebimento de
     R$ 1.300,00 no dia. Os fiados em aberto dele são 9 e somam R$ 460,60.
  2. **R$ 232,00** de Paulo Henrique da Silva Machado (PH CELL `6419d9ef`) às 09:17 —
     comprovante marcado `apagado` (o PIX é de 18/12 21:36, reenviado no dia seguinte) e nada
     lançado. Em aberto dele: R$ 234,00 (82 + 34 + 52 + 66).
  3. **R$ 65,00** — NATHAN DELTA: o PIX de 10:09 de R$ 967,00 entrou no caixa como R$ 902,00
     (as baixas das 10:21 somam 902,00; a de 65,00 às 09:34 é do comprovante de 65,00 que
     ficou `apagado`). Falta uma baixa de R$ 65,00.
  4. **−R$ 14,00** — PIX de PONTO DIGITAL às 13:42 lançado no caixa sem comprovante no grupo
     (é o único item da lista "PIX sem comprovante").
  Conferido: 1.300 + 232 + 65 − 14 = 1.583.
- **Defeito de tela corrigido (a causa do "não bate")**: o quadro "PIX do dia — quem recebeu"
  mostrava em "PIX lançado no caixa (antes de devoluções)" só o PIX das VENDAS (R$ 934,00) e
  não somava o fiado quitado em PIX (R$ 5.196,00) — o aviso aparecia como R$ 6.779,00 de
  comprovante a mais. `pixDosClientesNoTurno` (`lib/pix-pendentes.ts`) agora soma as duas
  coisas e a tela mostra R$ 6.130,00, igual ao fechamento. Teste novo em
  `test/pix-conciliacao.test.ts`. Reforço e retirada em PIX seguem fora desse número (não é
  PIX de cliente).

Nada foi lançado no banco: os três PIX sem baixa (1.300,00 / 232,00 / 65,00) esperam o dono
dizer quais fiados foram quitados.

### Continuação — 21/12 (manhã): causa do R$ 1.300,00 achada

O caixa `4ff768a1` **continua aberto** (aberto 19/12 08:05; domingo 20/12 a loja não abriu;
segunda 21/12 as vendas já estão caindo nele). Números de agora: PIX lançado R$ 6.282,00
(934,00 de vendas + 5.348,00 de fiado em PIX), comprovantes válidos R$ 7.865,00 (34),
diferença ainda **R$ 1.583,00**.

- **R$ 1.300,00 — o PIX de WILLIAM FERNANDES DE MORAES (LOJA CAMPISTA `63fdeca9`) foi baixado
  em DINHEIRO.** Às 14:35 de 19/12 chegou o comprovante de R$ 1.300,00 e às 14:36 a loja deu
  15 baixas de fiados dele somando exatamente R$ 1.300,00 (18202 R$ 23,60, 18653 R$ 45,00,
  18680 R$ 45,00, 18702 R$ 142,00, 18840 R$ 154,00, 18878 R$ 16,00, 18879 R$ 50,00, 18905
  R$ 76,00, 18913 R$ 92,00, 19007 R$ 114,00, 19199 R$ 82,00, 19329 R$ 49,00, 19339
  R$ 289,00, 19408 R$ 81,00, 19539 R$ 41,40 — esta última de um fiado de R$ 55,00, ficou
  R$ 13,60 em aberto) com `forma_pagamento = 'Dinheiro'`. Conserto: trocar as 15 para PIX
  (movimentos + histórico). Efeito: gaveta esperada de R$ 3.048,00 para R$ 1.748,00 e PIX
  lançado para R$ 7.582,00 — a diferença do PIX cai para R$ 283,00 (232 + 65 − 14).
  **Espera autorização do dono** (nada foi mudado).
- R$ 232,00 do PH CELL: nenhuma baixa em nenhum caixa desde 19/12 (as baixas dele são as de
  21/12 08:12, 52 + 66 + 34 = R$ 152,00, do PIX de R$ 152,00 das 08:13).
- R$ 65,00 do NATHAN DELTA: 11 baixas em PIX somando R$ 967,00; comprovantes dele somam
  R$ 1.032,00 (967,00 + os 65,00 do comprovante apagado, PIX de 05/12).
- R$ 14,00 do PONTO DIGITAL (13:42) segue sem comprovante.

Explicação na área de trabalho: `explicacao-caixa-teresopolis-19-12-2026.txt`.

### Conserto aplicado (21/12, autorizado pelo dono)

`scripts/arquivo/consertar-caixa-tere-19-12-pix.mjs --aplicar` (backup
`docs/registros-banco/2026-12/backup-caixa-tere-19-12-pix-2026-12-21T11-46-58-917Z.json`):

1. **LOJA CAMPISTA**: as 15 baixas de R$ 1.300,00 (14:36 de 19/12) passaram de Dinheiro para
   PIX, no movimento e na linha do `historico_pagamentos` de cada fiado.
2. **PONTO DIGITAL**: o recebimento de R$ 14,00 das 13:42 (movimento `714bc7c4`, fiado #20028
   `cb360766`) passou de PIX para Dinheiro — o dono confirmou que o PONTO DIGITAL não fez
   pagamento em PIX.
3. **NATHAN DELTA**: R$ 65,00 baixados em PIX via `receber_fiado_reais` nos fiados mais
   antigos em aberto da loja (FIFO): #18106 R$ 4,00 (quitado), #19578 R$ 49,63 (quitado) e
   #19611 R$ 11,37 (parcial, ficam R$ 40,63 em aberto), com movimento de recebimento em PIX
   no caixa. O #20112 (R$ 137,00) é de Petrópolis e não entrou.
4. **PH CELL R$ 232,00: não era furo.** O comprovante apagado de 19/12 09:17 é o PIX de
   18/12 18:36, já baixado no caixa de 18/12 às 18:57 em três fiados: #19943 R$ 214,00,
   #19374 R$ 14,00 e #19305 R$ 4,00 (R$ 232,00 no total). O dono confirmou que as notas em
   aberto foram quitadas.

**Como ficou:** PIX lançado no caixa **R$ 7.633,00** (934,00 de vendas + 6.699,00 de fiado em
PIX) contra R$ 7.865,00 de comprovantes — a diferença de **R$ 232,00 é o comprovante repetido
do PH CELL**; sem ele o PIX fecha exatamente. Gaveta esperada: R$ 3.048,00 → **R$ 1.762,00**
(−1.300,00 do LOJA CAMPISTA + 14,00 do PONTO DIGITAL).

### Caixa fechado em 21/12 09:05

`scripts/arquivo/fechar-caixa-tere-2026-12-19.mjs --aplicar` (backup
`docs/registros-banco/2026-12/backup-fechar-caixa-tere-19-12-2026-12-21T12-05-42-021Z.json`),
mesma régua do botão "Fechar caixa":

- sem retirada/sangria em dinheiro sem destino (bloqueio do dono) — nada a travar;
- esperado pelo RPC `calcular_valor_esperado`: **R$ 1.762,00** (troco 200,00 + vendas em
  dinheiro 478,00 + fiado recebido em dinheiro 1.084,00 − retiradas 0,00);
- a loja não informou contagem diferente: fechou com **R$ 1.762,00**, divergência zero
  (limite configurado R$ 20,00) e isso registrado em `obs_fechamento`;
- PIX do dia do fechamento: **R$ 7.865,00 em 34 comprovantes, todos da conta da loja
  (STOR ONE LTDA)** — nenhum fornecedor, nada abatido; rastro em `caixas.pix_resolucao`;
- `fechado_em` 21/12 09:05 de Brasília.

Teresópolis ficou **sem caixa aberto** — a funcionária abre o novo (as vendas de 21/12 são
todas em fiado e vale-crédito, nenhum dinheiro entrou depois do fechamento). Explicação
atualizada na área de trabalho: `explicacao-caixa-teresopolis-19-12-2026.txt`.

## Rodada de 19/12/2026 (tarde) — almoço de terça na escala da Isabella

Pedido do dono: "ajustar horário Isabella de terça (adicionar almoço de 13 às 14h)". Isabella
Beatriz Ferreira de Assumpcao (perfil `ba49bb9e`), Petrópolis: a linha de **terça**
(`escalas.dia = 2`, `a5cb930e`) era a única das cinco sem pausa (segunda, quarta, sexta e
sábado já tinham). Gravado `pausa_inicio 13:00:00` e `pausa_fim 14:00:00`; o turno planejado
de terça cai de 10h para 9h (entrada 09:00, saída 19:00).
`scripts/arquivo/ajustar-escala-isabella-terca-almoco.mjs`, backup
`docs/registros-banco/2026-12/backup-escala-isabella-terca-2026-12-19T16-28-44-750Z.json`.
Cobertura de terça 13:00–14:00 em Petrópolis continua com Brunna Furtado Gonçalves, Marcel
Eduardo De Azevedo Zampini e Maria Eduarda Kappler da Silva.

## Rodada de 19/12/2026 (tarde) — quatro baixas de fiado em PIX que eram dinheiro (Petrópolis)

O dono avisou: quitou em PIX, mas recebeu em dinheiro. Caixa de Petrópolis `7131b354`
(aberto, abertura R$ 200,00 às 07:57 de Brasília). Conserto:
`scripts/arquivo/consertar-caixa-pet-19-12-pix-para-dinheiro.mjs` (backup
`docs/registros-banco/2026-12/backup-pix-para-dinheiro-pet-19-12-2026-12-19T16-15-18-532Z.json`),
movimentos de caixa e linhas do `historico_pagamentos` passaram de PIX para Dinheiro:

- DENER PEDREIRA DE AMORIM ALMEIDA (`685316b3`), três baixas às 13:01:19: fiado #20265
  R$ 52,00 (movimento `f9cd3e90`), #19024 R$ 40,00 (`18f86160`), #18843 R$ 18,00
  (`e694660e`) — R$ 110,00 no total;
- BRUNA ALVES (`63d91da5`), fiado #20257 R$ 82,00 às 13:01:53 (`7cf77ed5`).

Gaveta esperada: R$ 1.173,50 → **R$ 1.365,50** (+R$ 192,00); o PIX lançado do dia cai os
mesmos R$ 192,00, porque nada entrou por PIX. Baixas antigas dos mesmos fiados (R$ 56,00 em
dinheiro e R$ 52,00 + R$ 2,00 em vale-crédito no #18843) não foram tocadas.

**Ficou em aberto:** a venda #20265 (bateria LG K22, R$ 55,00, fiado) recebeu R$ 52,00 —
sobram **R$ 3,00** no fiado `34e28e95`, ainda `pendente`. Espera o dono dizer se foi desconto
ou se o cliente pagou os R$ 55,00.

Explicação gravada na área de trabalho: `explicacao-caixa-petropolis-19-12-2026.txt`.

## Rodada de 19/12/2026 (tarde) — foco em dezembro

Ordem do dono: "não quero nada de mês passado agora, vamos focar em dezembro". O que sobrou
das duas conferências em setembro, outubro e novembro fica como está (registrado abaixo, sem
ação): as 11 linhas de `pagamentos_venda` órfãs de 29/11 (R$ 297,00), as duas compras de
mercadoria na categoria Vendas, as duas contas com `valor_pago` acima do `valor` e os 6 PIX
na chave encerrada da IG FRANCA (inclusive o R$ 45,00 de 28/11 do RODOLFO SOARES). O teste
e2e do PDV já não deixa pagamento órfão (commit `c5d2e96e`).

**Feito hoje, só de dezembro:**

- **Chave de nome do ARNALDO RIBEIRO TAVARES FILHO** (`pessoa_chaves_pix` `a5b0f4dc`, ficha
  ARNALDO MOTOBOY `6514946c`, criada em 07/12): `tipo` estava nulo; preenchido
  "Nome no comprovante", igual às outras 13 linhas sem chave
  (`scripts/arquivo/preencher-tipo-chave-arnaldo.mjs`, backup em
  `docs/registros-banco/2026-12/backup-tipo-chave-arnaldo-2026-12-19T12-33-58-925Z.json`).
- **Régua 2 do qa-invariantes (chave Pix repetida entre contas)**: passou a acusar só quando
  os **titulares são diferentes**. A chave que recebe o PIX das duas lojas é a mesma conta
  (STOR ONE LTDA, chave `67262680000192`), cadastrada uma vez por loja porque o "PIX do dia
  para esta conta" lista a conta da própria loja (`lib/pix-do-dia-bot.ts`). Não era erro.
- **Dezembro sem falha no qa-invariantes.** `npm run verificar:banco` agora: 48 OK / 1 falha
  (a de novembro).

**Pendências de dezembro esperando o dono:**

1. Notas **153 e 158** (ESPECIAIS SAO PAULO, criadas em 10/12, `valor_total` 0,00, pendentes,
   sem item): apagar ou preencher.
2. **NYCOLAS SIQUEIRA FERREIRA** (`68ade4f1`) — fiado #16424, R$ 99,50, vencido em 01/12,
   pendente numa ficha **desligada** (7 vendas): reativar a ficha ou cobrar.
3. **Pró-labore no nome do dono sem `pessoa_id`**: 14 linhas, R$ 42.000,00 — 2 de dezembro
   (R$ 4.000,00 Petrópolis + R$ 2.000,00 Teresópolis, vencimento 30/12) e 12 já agendadas até
   06/2027. Existe a ficha Indrique Gomes França (`63ff81ae`, CPF 07945454755): ligar ou
   deixar por nome.

## Rodada de 19/12/2026 (tarde) — conferência do banco destravada

`scripts/qa-invariantes.mjs` (50 invariantes, só leitura) e `scripts/qa-ligacoes.mjs`
(ligação entre telas, só leitura) exigiam `SUPABASE_ACCESS_TOKEN` no ambiente e nunca
rodaram nesta máquina: o token de gestão do projeto não existe aqui nem em `.env.local`,
nem nas variáveis do Windows, nem no projeto da Vercel. Os dois passaram a ler o token
também de `.env.local` (arquivo fora do git) e, quando ele falta, param com a mensagem
dizendo onde criar (`https://supabase.com/dashboard/account/tokens`, token começando com
`sbp_`). O dono gerou o token em 19/12 e ele ficou em `.env.local` (fora do git); as duas
conferências rodaram pela primeira vez. Commits `cc114cd0` (scripts) e `c5d2e96e` (e2e).

**Resultado de `npm run verificar:banco` (qa-invariantes): 46 OK, 3 FALHA do mês + 3
históricas.**

- **11 pagamentos de venda sem venda — R$ 297,00** (`pagamentos_venda` cujo `venda_id` não
  existe; todos R$ 27,00, forma FP001, entre 29/11 18:45 e 29/11 22:12 de Brasília). Causa
  achada: a limpeza do `e2e/pdv.spec.ts` apagava `itens_venda` e `vendas` e **não** apagava
  `pagamentos_venda` — cada execução do teste deixava um pagamento órfão. Corrigido no teste
  (apaga o pagamento antes da venda, e falha de exclusão entra em `errosLimpeza`). As 11
  linhas que já estão no banco **não** foram apagadas: é exclusão em produção, espera
  autorização do dono.
- **Chave Pix repetida entre contas — 1**: `Conta Principal Petrópolis (PagBank)`
  (`24bff81f`) e `Conta Principal Teresópolis (PagBank)` (`46f729d4`) estão as duas ATIVAS e
  as duas com a chave `67262680000192` (STOR ONE LTDA). Ler `docs/mapa/contas-e-pix.md`: a
  conta é uma só; duas contas ativas com a mesma chave é cadastro, não dinheiro — decidir se
  Teresópolis fica sem chave ou se as duas viram uma.
- **Linha só com nome sem tipo — 1**: `pessoa_chaves_pix` `a5b0f4dc`, favorecido ARNALDO
  RIBEIRO TAVARES FILHO (ficha ARNALDO MOTOBOY `6514946c`), `chave` nula e `tipo` nulo; as
  outras 19 linhas de nome usam o tipo "Nome no comprovante".
- Históricas (set/out, marcadas `hist`, nada tocado): 2 compras de mercadoria ainda na
  categoria "Vendas" (H2O R$ 85,00 pago em 08/10 e R$ 612,00 cancelado em 26/11); 2 contas
  com `valor_pago` acima do `valor` (ADL R$ 58,00 com R$ 135,00 pagos em 12/09; INOVA
  R$ 769,90 com R$ 782,90 em 20/10); **6 PIX na chave da IG FRANCA (encerrada)** — 5 de
  outubro (R$ 415,00, EDSON MIRANDA DA SILVA) e **1 novo: R$ 45,00 em 28/11 15:17 de
  Brasília, pagador Rodolfo Soares de Oliveira Ramos**. Esse último caiu no fechamento de
  Petrópolis de 28/11 como `naoIdentificado` (R$ 45,00), o cliente RODOLFO SOARES
  (`63d91daf`) não tem venda nem fiado em novembro: é cliente pagando na chave velha, o
  dinheiro não entra em conta da loja. Precisa o dono dizer se cobra do cliente.

**Resultado de `node scripts/qa-ligacoes.mjs`: 34 OK, 1 FALHA do mês + 4 avisos.**

- **2 notas sem item**: notas 153 e 158, fornecedor ESPECIAIS SAO PAULO (`64a962b5`),
  criadas em 10/12, `valor_total` 0,00, `status` pendente, sem nenhuma linha em
  `itens_nota_entrada`. Nota vazia sobrando do importador; apagar ou preencher (espera o
  dono).
- Avisos: 86 trocas guardando o nome antigo no texto (histórico), 10 comprovantes de
  novembro sem valor lido, 1 nome com pendência e sem `pessoa_id` desde 11/2026 (é o próprio
  Indrique Gomes França, 14 linhas, R$ 42.000,00 — provável retirada/empréstimo sem ficha) e
  2 cadastros desligados com pendência (ALMA TECH ACESSÓRIOS R$ 1.236,00 e NYCOLAS SIQUEIRA
  FERREIRA R$ 99,50).

## Rodada de 19/12/2026 (tarde) — arrumação do cadastro (pedido do dono: "deixa tudo padrão")

**Fichas duplicadas vazias apagadas** (`scripts/arquivo/apagar-fichas-duplicadas-vazias.mjs`):
- `inova` (0dcb7839…, cópia inativa) — a boa é a INOVA (63fcac1f);
- `WALLACE SAMPAIO PIMENTEL` (6974ea0b…, cópia inativa) — a boa é Wallace Sampaio
  Pimentel (6a450c0e, com CPF).
Nenhuma das duas tinha uma referência sequer (lançamentos, vendas, créditos, chaves, notas,
pedidos, OS, encomendas). Backup com as linhas completas:
`docs/registros-banco/2026-12/backup-apagar-fichas-duplicadas-2026-12-19T11-46-20-763Z.json`.
Ficou **um** nome repetido: `nova opcao` — e os dois são ATIVOS e têm histórico (o com CPF
tem 102 vendas, 23 lançamentos, 23 créditos e 3 pedidos; o sem CPF tem 13 lançamentos). Não
foi mexido: precisa o dono dizer se são o mesmo cliente e qual ficha fica.

**"h20" (zero no lugar da letra O) juntado no H2O** — `scripts/arquivo/padronizar-h2o-h20-e-fantasma-615.mjs`:
o cadastro `h20` (1ba40682…, criado por engano em 05/12) tinha 8 linhas: 4 "PAGAMENTO DE
MERCADORIA" pagos em PIX (R$ 3.095,17 · R$ 418,00 · R$ 2.592,40 · R$ 1.389,62) e 4
créditos negativos que o abatimento gerou porque o cadastro não tem nota. As 8 linhas
passaram para o H2O (698ca68b…) e o cadastro `h20` foi apagado. Saldo do H2O em aberto:
**R$ −9.007,62** em 23 linhas (crédito — antes eram R$ −1.512,43 no H2O mais R$ −7.495,19
presos no h20).

**Dívida fantasma de R$ 615,90 cancelada** — linha `c8d6c617` ("PAGAMENTO DE MERCADORIA",
pagar pendente, H2O, sem `pessoa_id`, criada em 17/12 20:45 por João Vítor Maximiano
França). É o mesmo R$ 615,90 do PIX do dia que o fechamento de Teresópolis já abateu às
20:14:24 na NOTA 152. Cancelada e ligada ao H2O — por nome, ela só servia para criar
dívida falsa.

**Aluguel do Edson Canedo ligado à ficha** — `scripts/arquivo/ligar-aluguel-edson-canedo.mjs`:
as 12 parcelas pendentes do "aluguel loja petropolis" (R$ 2.600,00 cada, R$ 31.200,00)
estavam só pelo nome; a ficha Edson Canedo (caffd4e4…) existe e as duas parcelas antigas
pagas já estavam nela. Agora estão as 12 também.

**Conferido depois:** `node scripts/conferir-divida-fornecedor.mjs` → **PROBLEMAS
ENCONTRADOS: 0** (todos os fornecedores com "por ID" igual a "por NOME");
`conferir-vale-tela-vs-banco.mjs` → 10 iguais, 0 dobrados, 0 diferenças;
`conferir-fiado-por-cliente.mjs` → 0 fiado sem dono (1 ligado só pela venda);
`npm run verificar` exit 0. Os scripts `qa-invariantes.mjs` e `qa-ligacoes.mjs` continuam
sem rodar porque exigem `SUPABASE_ACCESS_TOKEN`, que não está no ambiente.

**Cruzamento das telas que dependem do que foi mudado** (`scripts/arquivo/verificar-alinhamento-19-12.mjs`,
só lê): nomes repetidos entre fichas ATIVAS = só `nova opcao` (as duas usadas — decisão do
dono) · lançamento com `pessoa_id` que não existe mais = 0 · pagar pendente só pelo nome
com ficha existente = 0 · ficha INOVA ativa e com CNPJ · PIX do dia das duas lojas na
chave do INOVA e o comprovante casa com a ficha (conferido também no fechamento de
18/12 de Teresópolis: R$ 3.872,70 abatidos) · H2O pendente por id = por nome =
R$ −9.007,62, `h20` apagado, linha de R$ 615,90 cancelada · lembretes de pagamento às
05:00:00 e às 08:17–08:47 o dono marcou 6 dos 8 como pagos, sobrando 2 pendentes
corretamente · caixas abertos de 19/12 sem trava de retirada: Petrópolis com PIX igual aos
comprovantes (diferença R$ 0,00) e Teresópolis com R$ 12,00 a mais no PIX lançado
(R$ 385,00 contra R$ 373,00) — dia em andamento, o comprovante pode ainda chegar.

**O que o dono reportou:** o sistema não deixava lançar pagamento do INOVA: "fala que
fornecedor não tem cadastro aqui".

**Causa:** o erro vem de `criarLancamento` (`app/painel/financeiro/actions.ts:124`), quando
`pessoaIdPorNome` não acha UM cadastro. A base tem **duas** fichas com `nome_norm = 'inova'`:
`63fcac1fb418e8b1b3a3471e` ("INOVA", fornecedor, ativo, com o CNPJ 37.010.872/0001-40
gravado em 17/12) e `0dcb7839-1dc6-408d-86c6-b4f4fb7811eb` ("inova", tipo ambos,
**inativo**). A busca por nome devolvia null sempre que havia mais de uma — de propósito,
para não ligar na pessoa errada —, então a cópia velha inativa travava o fornecedor.
Na base inteira (2.156 pessoas) só há 3 nomes repetidos: `inova` (1 ativo + 1 inativo),
`wallace sampaio pimentel` (1 ativo + 1 inativo) e `nova opcao` (2 ativos, ambíguo mesmo).

**Correção** (`lib/pessoa-por-nome.ts`): extraída `escolherPessoaPorNome` — **um só ficha →
usa ela; mais de uma → fica com a única ATIVA; dois ativos → continua null** (ambíguo de
verdade). A busca passou a trazer `ativo` e a limitar em 10 linhas, e a rede de segurança
dos espaços duplos usa a mesma regra. Teste novo em `test/pessoa-por-nome.test.ts` (nome
duplicado com um ativo). `npm run verificar` exit 0. Conferido contra a base:
`pessoaIdPorNome('INOVA')`, `'inova'` e `'Inova'` → `63fcac1fb418e8b1b3a3471e`;
`WALLACE SAMPAIO PIMENTEL` → o cadastro ativo; `NOVA OPCAO` → null (dois ativos).
O conserto é código: só vale depois do deploy da Vercel.

## Rodada de 19/12/2026 — avisos de pagamento passam a aparecer às 05:00

**O que o dono pediu:** "pode por pra começar os avisos às 5am brasil". Ele perguntou
antes por que os avisos de pagamento não estavam no app no sábado de manhã (08:08): a hora
deles era **09:00** e o lembrete só entra na barra **depois da hora marcada**
(`lib/lembretes.ts`, `pendentesDeHoje`: hoje e antes da hora é agenda, não lembrete — e
ainda: só o master vê pagamento, e ele fica pendente até ser marcado, não desaparece no
dia seguinte).

**Feito** (`scripts/arquivo/ajustar-hora-lembretes-pagamento-5h.mjs --aplicar`): os **11**
lembretes com `tipo = 'pagamento'` passaram de `hora = 09:00:00` para **`05:00:00`** (os 8
ativos e os 3 pausados, para não ficarem diferentes quando forem reativados). A hora é
comparada em minutos do dia no fuso de São Paulo (`hojeSP`), então 05:00:00 = 05:00 em
Brasília — sem migration. Conferido pelo próprio cálculo do app: às 08:12 o
`pendentesDeHoje` já devolvia os 8 pagamentos ativos como pendentes, todos com hora 05:00.
Backup e DESFAZER:
`docs/registros-banco/2026-12/backup-hora-lembretes-pagamento-2026-12-19T11-12-32-390Z.json`.

## Rodada de 18/12/2026 (noite) — caixa de Teresópolis: os R$ 50,00 do RENAN e os R$ 87,00 do LEONARDO

**O que a loja mandou (23:13 e 23:19):** "18:40 RENAN BENTO CALASANS DOS SANTOS
R$ 50,00 — pago em dinheiro e lançado em pix, eu (vitor) lancei errado" ·
"11:52 LEONARDO ROCHA R$ 87,00 — quitaram ele no pix sem ele pagar, cancelar lançamento
de pix" · "805 no caixa real, 753 sistema, diferença de 50 lançamento errado, 2 sobrando".

**A) RENAN BENTO CALASANS DOS SANTOS — R$ 50,00.** O movimento `e3e63f50` (fiado #20144,
18:40:10) estava em PIX e era dinheiro: virou **Dinheiro**, e a entrada de R$ 50,00 no
`historico_pagamentos` do fiado também (a de R$ 7,00, das 18:42:55, continua PIX). Gaveta
esperada: R$ 753,00 → **R$ 803,00**.

**B) LEONARDO ROCHA — R$ 87,00.** O PIX das 11:52:31 é do **RICARDO DA SILVA FERREIRA**
(o bot marcou `cliente_sistema` como "leonardo rocha" e a venda #20005 foi lançada para o
LEONARDO). O cliente pagou uma vez só, e a venda refeita 5 minutos depois é a #20007, do
RICARDO. Ou seja, a #20005 e a devolução dela eram fantasmas: `cancelar_venda` na #20005
(recebível removido; estoque 0 porque a devolução `0a1456ab` já tinha devolvido a peça) e
apagado o lançamento `27539462` "Devolução — LEONARDO ROCHA", R$ 87,00 em PIX que tirava
dinheiro da Conta Principal Teresópolis sem nunca ter saído.

**Conferido depois** (`scripts/arquivo/consertar-caixa-tere-2026-12-18.mjs --aplicar`):
gaveta esperada **R$ 803,00** contra **R$ 805,00** contados → sobram **R$ 2,00**. Não há
lançamento de R$ 2,00 sem registro no caixa (o único é o fiado da CENTER CEL, R$ 2,00 em
dinheiro às 11:15:30, que já entra no esperado); pode ser engano na contagem ou a
devolução de R$ 55,00 do MARCUS VINICIUS SANTANA LEAL (18:55:08) ter sido paga com outro
valor. Fica para a loja reconferir ou fechar com R$ 2,00 de sobra.

**Aviso que ficou no PIX do caixa:** PIX lançado **R$ 8.294,20** (R$ 2.303,50 de vendas +
R$ 5.990,70 de fiado recebido) contra **R$ 8.507,00** de comprovantes do grupo →
**comprovante a mais de R$ 212,80**. Antes dos dois consertos a diferença era de R$ 75,80
(os dois lançamentos errados estavam mascarando parte do furo). Não trava o fechamento
(é aviso), mas precisa ser investigado — não foi mexido. Backup e DESFAZER:
`docs/registros-banco/2026-12/backup-conserto-caixa-tere-2026-12-18-2026-12-19T10-37-36-169Z.json`.

## Rodada de 18/12/2026 — vendas #20050 e #20051 lançadas em PIX por engano (canceladas)

**O que o dono mandou:** "venda 20050 e 20051 foram lançadas no PIX, mas ela nem fez esses
pedidos, apenas cancelar o lançamento no sistema".

**O que havia** (caixa aberto de Petrópolis `544350b6`, aberto 09:06):
- #20050 — R$ 4,00 em PIX, película 3D Xiaomi Note 13, cliente LR CELL / LETICIA
  MALHEIROS REISSINGER, 13:20:32;
- #20051 — R$ 2,39 em PIX, a mesma película, cliente LR ASSISTENCIA TECNICA, 13:22:51.
Os dois itens saíram do estoque do depósito `63d9054d59a9c829747233d4`. Antes do pedido, a
loja já tinha feito duas devoluções com crédito (R$ 2,39 às 13:21:35 e R$ 4,00 às 13:22:13)
e estornado os dois créditos às 13:25:28 e 13:25:40, então o crédito da cliente ficou em
zero.

**Feito** (`scripts/arquivo/cancelar-vendas-20050-20051.mjs --aplicar`, pelo RPC
`cancelar_venda`): as duas vendas ficaram **cancelada**, com o recebível de cada uma
removido (lançamentos `0ebf6a28` e `f54493e3`). A #20051 devolveu 1 unidade ao estoque; a
#20050 devolveu 0 porque a unidade já tinha voltado pela devolução `d7bbd371` (13:22:13) —
o que sobrou foi só a marcação. Backup e DESFAZER:
`docs/registros-banco/2026-12/backup-cancelar-vendas-20050-20051-2026-12-18T21-18-30-844Z.json`.

**Conferido depois:** o PIX de vendas do caixa de Petrópolis foi de R$ 1.756,21 para
R$ 1.749,82 (−R$ 6,39) e o PIX lançado ficou em **R$ 3.792,07 = comprovantes R$ 3.792,07,
diferença 0,00**. Gaveta esperada R$ 1.690,03.

**Ponto que ficou como está:** a devolução `d7bbd371` (13:22:13) continua ligada à venda
#20050, que agora está cancelada (ela devolveu estoque e o crédito dela já tinha sido
estornado). Se o dono quiser, dá para cancelar essa devolução também para não deixar
devolução de venda cancelada no histórico.

**Retirada de R$ 0,03 do caixa de Petrópolis (fechamento travado).** O fechamento
respondia "Saíram R$ 0,03 do caixa sem destino: R$ 0,03 (//mari)". Era a retirada
`ea8012e2-6438-46ab-ab2c-a357e6001a0a`, em dinheiro, às 18:33:02 do dia 18/12, sem
`lancamento_id` — a trava da regra do dono (06/11). Ela ganhou o lançamento
`b4cbd450-5a9b-4b2f-98bb-df5478e0a8ee` no padrão da sangria do app (pagar, pago,
`Sangria / Retirada`, forma Dinheiro, sem conta, loja Petrópolis, descrição "Retirada do
caixa — acerto de gaveta R$ 0,03 (motivo registrado: //mari)") e o movimento passou a
apontar para ele (`scripts/arquivo/destinar-retirada-003-pet-18-12.mjs`). A trava soltou:
zero retiradas em dinheiro sem destino no caixa. O valor esperado da gaveta não mudou
(R$ 1.690,05). Lá no mesmo caixa tem também um reforço de R$ 0,05 escrito "ACERTO CX" às
18:38:06 — reforço não trava o fechamento. Backup e DESFAZER:
`docs/registros-banco/2026-12/backup-retirada-003-pet-18-12-2026-12-18T21-49-13-394Z.json`.
Alternativa que fica em aberto: se em vez de destinar o dono preferir apagar a retirada de
R$ 0,03, a gaveta esperada vai para R$ 1.690,08 (é só apagar o movimento e o lançamento).

## Rodada de 17/12/2026 — MOHAMED: duas notas de R$ 77,00 com o mesmo PIX (venda #19915 cancelada)

**O que a loja pediu:** "foram feitas duas notas pro mesmo cliente, ele só ficou com uma,
as duas foram quitadas com o mesmo PIX, então está dando uma sobra no sistema no valor da
nota... conseguiria cancelar o pagamento do sistema e a nota — nota 19915, frontal G05 com
aro vivid, R$ 77,00". O dono confirmou: "cancela essa 19915".

**O que havia:** o caixa aberto de Teresópolis de 17/12 (`541dfa08`, aberto 08:04) com PIX
lançado R$ 3.455,90 contra R$ 3.378,90 de comprovantes — **R$ 77,00 de sobra**. Cliente
MOHAMED (`642ebd855c7de94b6421d979`, telefone 21994945177), duas vendas do mesmo produto
(FRONTAL MOTOROLA G05 XT2523/G15 LCD PREMIUM VIVID COM ARO), ambas de R$ 77,00:
- #19915 (17:17:26) — lançada em fiado e quitada 13 s depois em PIX: recebimento
  `6301e650-4174-45eb-9242-914d1094a4a8` "Fiado recebido — MOHAMED" e recebível
  `5a4b46fb-909e-4625-9d7e-cc71301ed2ec`;
- #19929 (18:23:30) — a mesma peça, já lançada como PIX pago.
O comprovante do grupo é **um só**: R$ 77,00 das 17:16:37 (MOHAMED KHAYRAN → ATRATIVA
ACESSÓRIOS). O das 18:24:01 é o mesmo PIX reenviado e o bot marcou como `apagado`, então
não entra na conta.

**Feito** (`scripts/arquivo/cancelar-venda-19915-17-12.mjs --aplicar`): `cancelar_venda` na
#19915 (devolveu 1 frontal ao estoque e removeu o recebível) e apagado o movimento
`6301e650` do caixa (o `cancelar_venda` não mexe em movimento do caixa).
Backup e DESFAZER: `docs/registros-banco/2026-12/backup-cancelar-venda-19915-17-12-2026-12-17T23-11-57-096Z.json`.

**Conferido depois:** PIX lançado no caixa R$ 3.378,90 (R$ 1.912,50 de vendas + R$ 1.466,40
de fiado recebido) = comprovantes R$ 3.378,90 → **diferença 0,00**. Gaveta não mudou (era
PIX): esperado segue R$ 465,00. A #19929 fica como a venda válida. O MOHAMED só tem um
fiado antigo em aberto, #18996, de R$ 4,00.

**Fechamento** (`scripts/arquivo/fechar-caixa-tere-2026-12-17.mjs --aplicar`, ordem do dono
"pode fechar"): caixa `541dfa08` fechado em 17/12 às 20:14:24 (São Paulo) com
R$ 465,00 = valor esperado da gaveta — a loja não informou contagem diferente, e isso
ficou escrito em `obs_fechamento`. `pix_resolucao`: **H2O R$ 615,90 abatido** (7
comprovantes), J V M FRANCA ELETRONICOS R$ 1.269,00 como conta nossa (10 comprovantes) e
**ATRATIVA ACESSORIOS (INOVA) R$ 1.494,00 sem baixa** (19 comprovantes) — o cadastro INOVA
(`63fcac1fb418e8b1b3a3471e`) está sem `cpf_cnpj`; o comprovante traz o documento
37010872/0001-40, e sem o CNPJ no cadastro `casarFornecedor` (lib/pix-destinos.ts) não
casa (a chave é e-mail e o nome não é parecido). Assim que o CNPJ entrar no cadastro, a
baixa pode ser feita. Backup e DESFAZER:
`docs/registros-banco/2026-12/backup-fechar-caixa-tere-2026-12-17-2026-12-17T23-14-24-627Z.json`.
Resumo para a atendente na área de trabalho do dono:
`resumo-atendente-caixa-teresopolis-17-12-2026.txt`.

**CNPJ do INOVA e baixa dos R$ 1.494,00** (`scripts/arquivo/cadastrar-cnpj-inova-e-baixar-pix-17-12.mjs
--aplicar`, ordem do dono: "ATRATIVA ACESSÓRIOS, que é o fornecedor INOVA, cadastra e lança
agora"): o cadastro INOVA (`63fcac1fb418e8b1b3a3471e`) recebeu `cpf_cnpj =
37.010.872/0001-40` e, com isso, os 19 comprovantes da ATRATIVA passaram a casar como
fornecedor. Baixa pela régua do app (`abaterNaDivida`, forma "PIX do cliente ao
fornecedor", sem conta): **R$ 1.494,00 abatidos** na nota do INOVA de Teresópolis, que
foi de R$ 12.467,36 para **R$ 10.973,36**. Dívida total do INOVA nas duas lojas:
R$ 29.531,70 → **R$ 28.037,70** (Teresópolis 10.973,36 + Petrópolis 17.315,94, com duas
linhas negativas de trocas de −107,26 e −144,34). O `caixas.pix_resolucao` do caixa
`541dfa08` foi corrigido: `naoIdentificado` zerou e a entrada "INOVA (ATRATIVA ACESSÓRIOS)
· resolvido 1.494,00 · abatido 1.494,00 · 19 comprovantes" entrou em `fornecedores`.
Backup e DESFAZER:
`docs/registros-banco/2026-12/backup-cnpj-inova-baixa-1494-2026-12-17T23-47-28-738Z.json`.

## Rodada de 16/12/2026 (noite) — DENILSON PEÇAS: PIX de R$ 87,00 que deveria ser R$ 72,00

**O que o dono reportou:** "denilson peças pago 75 no pix, mas quitaram 87 no sistema no
pix dele... teria que cancelar esse lançamento 87 numa nota dele". O caixa aberto de
Teresópolis de 16/12 (aberto 14:41) acusava "Diferença de R$ 15,00 contra o caixa
(comprovante a menos)": PIX lançado R$ 1.839,20 contra R$ 1.824,20 dos comprovantes do
grupo. Conferência cliente por cliente mostrou que a diferença era toda do DENILSON PEÇAS.

**O que havia (vendas do DENILSON PEÇAS em 16/12):**
- #19614 R$ 15,00 em PIX, placa conector Motorola G05/G15 (15:21) — casa com o comprovante
  de R$ 15,00 das 15:22:14 (DENILSON DOS SANTOS SILVA). Certa.
- #19646 R$ 87,00 em PIX, frontal Motorola One Fusion (16:30) — o comprovante das 16:30:31
  é de **R$ 72,00**: os R$ 15,00 que sobravam.
- #19647 R$ 117,00 (frontal 87 + placa conector One Fusion 30, 16:38) — venda concluída com
  o a receber cancelado; a placa e o frontal já tinham voltado por devolução (`b1b5b667`,
  17:19:13).
- #19656 R$ 87,00 em fiado (placa conector One Fusion 15 + frontal One Fusion 72, 17:18) —
  a venda refeita com os preços certos, mas em fiado e pendente.
- O comprovante de **R$ 75,00** das 16:46:30 é do LUCIANO PEREIRA DA COSTA BARBOSA e casa
  com a venda #19648 dele (placa conector LG K22 20 + bateria LG K22 55) — é outra venda,
  não é do DENILSON PEÇAS.

**Consertos** (`scripts/arquivo/consertar-denilson-pecas-16-12.mjs --aplicar`, autorizados
pelo dono com "ok pode", pelos RPCs do app):
1. `cancelar_venda` na #19646 — devolveu 1 frontal ao estoque e tirou o recebível de
   R$ 87,00;
2. `cancelar_venda` na #19647 — devolveu 1 lançamento (o estoque já tinha voltado pela
   devolução de 17:19);
3. `receber_fiado_reais` de R$ 72,00 em PIX no fiado #19656 (comprovante das 16:30:31) e
   recebimento gravado no caixa (`f5bda26e-f616-4d73-8ca3-39f15bd7940e`, motivo "Fiado
   recebido — DENILSON PEÇAS", PIX, R$ 72,00, 16:30:31).
Backup e DESFAZER: `docs/registros-banco/2026-12/backup-conserto-denilson-pecas-16-12-2026-12-16T23-00-57-599Z.json`.

**Conferido depois:** PIX lançado no caixa R$ 1.824,20 (R$ 806,20 de vendas + R$ 1.018,00
de fiado recebido) = comprovantes do dia R$ 1.824,20 → **diferença 0,00**. O DENILSON
PEÇAS fica devendo **R$ 15,00** (placa conector One Fusion), no fiado #19656. O PIX do dia
só tem conta nossa: STOR ONE R$ 1.526,20 (16 comprovantes) e J V M FRANCA ELETRONICOS
R$ 298,00 (2). Sem retirada em dinheiro sem destino, então o fechamento não tem trava —
falta só a contagem da gaveta da loja (esperado R$ 314,00).

## Rodada de 16/12/2026 — contas das duas lojas (PIX, cartão) e bot do PIX do dia

**Feito em Petrópolis:** a conta principal passou a ser "Conta Principal Petrópolis
(PagBank)", banco 290, agência 0001, conta 74488464-4, chave PIX 38.216.415/0001-70,
titular TECNOCELL CLOUD LTDA (conferido contra o comprovante do CNPJ na pasta do
dono). A conta do cartão virou "Cartão Petrópolis (Stone)", banco 197, conta
745262931 — antes estava como "ARQUIVADA — TON". Máquina Stone cadastrada (débito
1,69%; crédito 3,86% em 1x a 28,58% em 21x) e duas formas novas, **Pagamento Cartão
Crédito** e **Pagamento Cartão Débito**, ligadas a ela. As formas antigas ficaram
fora do PDV de Petrópolis (PagBank desativadas, TON movidas para Teresópolis).
Telefone/WhatsApp da loja corrigido para (24) 99826-6051.

**Feito em Teresópolis:** "Conta Principal Teresópolis (PagBank)", banco 290, conta
87763643-1, chave 69.719.272/0001-42, titular J V M FRANCA ELETRONICOS, ativada — é
a mesma conta da máquina (PIX e cartão caem nela). Máquina TON atualizada: débito
2,39%, crédito 4,99% em 1x e 5,59% de 2x a 18x; PIX 0%, então PIX da máquina e PIX
da chave são a mesma forma. As formas de cartão de Teresópolis passaram a apontar
para a conta dela.

**Defeito corrigido no caminho (`lib/conta-da-forma.ts`):** a regra "de qual conta
sai o dinheiro de uma forma" não lia a rota por loja (`forma_conta_loja`) e por isso
o PIX de Teresópolis caía na conta de Petrópolis. Agora a rota manda; sem rota, cai
no `conta_destino_id` como antes. Na mesma passada, **fiado e vale-crédito passaram
a não cair em conta nenhuma** (antes, quando a loja tinha uma conta bancária só, o
fallback de "banco ativo" creditava fiado — dívida — no banco). Testes em
`test/conta-da-forma.test.ts` (11/11). A rota do PIX foi cadastrada para as duas
lojas.

**PIX do dia:** Financeiro → Contas → cartão "PIX do dia", seletor por loja
(`lib/pix-do-dia-bot.ts`, em `configuracoes` chave `pix_do_dia:<loja>`). O bot lê a
escolha com cache de 60s. FOUR GLASSES COMERCIO LTDA entrou como fornecedor com a
chave 70.132.111/0001-37 — recebia as vendas de Petrópolis desde 08/12 (145
comprovantes, R$ 18.408,47) enquanto estava cadastrada como se fosse a conta da
loja.

**Bot do WhatsApp:** os dois processos (`tecnocell-bot` e
`tecnocell-bot-teresopolis`) e o vigia estão **em stopped**, pausados a pedido do
dono enquanto as contas são arrumadas. Para voltar: `pm2 start ecosystem.config.cjs`
e escanear o QR de `bot-whatsapp/data/QR-bot-<loja>.html`.

**Pendências:** escanear os QRs; decidir se o PIX do dia fica no seletor ou no
botão do título da conta a pagar; TON de Teresópolis homologada no CNPJ de Petrópolis
(conversa com a operadora); esconder contas arquivadas da lista; 792 pagamentos de
Petrópolis sem conta atribuída (R$ 91.122,36); "outras bandeiras" da TON (débito
2,98% e crédito 6,78%) não cabem no cadastro, que tem uma taxa por parcela.

## Rodada de 16/12/2026 — bloqueio total do cliente ALMA TECH ACESSÓRIOS

**O que o dono mandou:** parar de vender ao cliente ALMA TECH ACESSÓRIOS
(`pessoas.id` = `699323ff1b2a13fe99b5b842idpessoa`) e avisar por escrito, com
educação e base no direito comercial brasileiro, e depois bloquear o cliente
totalmente, em todas as telas e em todas as lojas.

**O que o cliente devia:** um fiado importado do SIGE, "A Receber — Fiado #207984",
loja Teresópolis: valor R$ 1.236,00, pago R$ 786,00, **saldo em aberto R$ 450,00**,
vencimento 13/09/2026 (último pagamento R$ 66,76 em 16/11/2026). Zero vendas no
TecnoCell e zero conta no app do cliente — toda a dívida é anterior à migração.

**Aviso entregue ao dono:** `docs/registros/2026-12/aviso-alma-tech.pdf` (fonte em
`aviso-alma-tech.txt`), gerado por `scripts/recibo-pdf.mjs`, que agora aceita tamanho
de fonte opcional na linha de comando. Base do texto: art. 5º, II e art. 170 da
Constituição Federal, art. 3º, IV da Lei 13.874/2019 e art. 421 do Código Civil,
com o saldo vencido como motivo objetivo. Encerramento total: sem produto, serviço,
orçamento, reserva, encomenda, venda a prazo nem crédito, em nenhuma loja e por
nenhum canal.

**Bloqueio gravado no cadastro** (`scripts/bloquear-cliente.mjs` + inativação):
`bloqueado_venda` = true, `nao_vender` = true com motivo, `ativo` = false e uma
observação na ficha com o histórico e a ordem de cobrar o saldo antes de atender.
Backup e DESFAZER em `docs/registros-banco/bloqueio-clientes-2026-12-16T17-58-37-636Z.json`
e `docs/registros-banco/inativo-cliente-2026-12-16T17-59-06-273Z.json`. O F9 do PDV e a
tela Fiados continuam mostrando o fiado, de propósito — a cobrança dos R$ 450,00 não
sumiu (a tela de crediário não filtra cadastro ativo).

**Regra nova no código (commit `a69a86f4`):** a tela de Ordens de Serviço era a única
que ainda aceitava qualquer cliente. Agora `buscarClientesOS` lista só cadastro ativo
(igual ao PDV, Pedidos e Encomendas), e `criarOS`, `criarClienteRapidoOS` e
`gerarOSDePedido` recusam cadastro inativo ou bloqueado — pelo `pessoa_id` e também
pelo nome digitado à mão (a OS aceita nome livre, que abriria OS com `pessoa_id` nulo
por fora do bloqueio). Erro de banco na conferência BARRA a OS em vez de abrir no
escuro. A decisão pura mora em `lib/bloqueio-venda.ts` (`erroCadastroSemAtendimento`
e `nomePareceCadastro`), com 14 testes em `test/bloqueio-venda.test.ts`.
`npm run verificar` = exit 0.

**Pendente:** o commit ainda não foi para o GitHub — o `push` precisa de permissão
elevada (gerenciador de credenciais do Windows) e o deploy da Vercel sai por conta do
dono.

## Rodada de 15/12/2026 (fechamento) — caixa de Teresópolis conferido, corrigido e fechado

**O que o dono mandou:** listou o caixa de Teresópolis de 15/12 com quatro pontos —
duas quitações erradas do JONATHAN MATHEUS VICTORIA DA ROCHA às 13:09 (R$ 62,00 e
R$ 50,63), dois recebimentos do MICHEL GARCIA às 18:13 (R$ 122,00 e R$ 18,00) que "era
dinheiro, lancei no PIX", a diferença de R$ 26,00 do PIX do ALVARO COELHO (IMBIU)
("26 a mais nos comprovantes pra pagar a van e arnaldo") — e fechou os números: PIX com
R$ 3.697,20 de comprovante contra R$ 3.948,83 no sistema; dinheiro com R$ 2.054 no
sistema e R$ 2.194 na caixa ("confere"). Pediu achar os erros, consertar e fechar o caixa.

**Consertos** (`scripts/arquivo/consertar-caixa-tere-2026-12-15.mjs --aplicar`, caixa
`cff758a3-78a3-421c-b831-a3dd0dc9734f`):
1. **MICHEL GARCIA R$ 122,00 (fiado #19447) + R$ 18,00 (fiado #19446)** — os dois
   movimentos `152ecf12` e `cb58ec06` e os dois lançamentos passaram de PIX para
   **Dinheiro** (o histórico também), e a conta bancária saiu (`conta_id` = null, porque
   dinheiro saiu da gaveta). Efeito: gaveta esperada de R$ 2.054,00 para **R$ 2.194,00**,
   exatamente o que a loja contou. PIX caiu R$ 140,00.
2. **JONATHAN MATHEUS VICTORIA DA ROCHA, 13:09** — R$ 62,00 (fiado #18885) e R$ 50,63
   (parte do fiado #18623) foram **desfeitos**: movimentos `73c666cb` e `2493d772`
   apagados, #18885 voltou para pendente (R$ 62,00 em aberto) e #18623 ficou com os
   R$ 36,37 pagos às 10:40 e R$ 50,63 em aberto. Motivo: é o MESMO PIX de R$ 113,00 do
   cliente, de **10/12** — o comprovante já tinha sido baixado às 10:40 (R$ 76,63 em
   #18593 + R$ 36,37 em #18623 = R$ 113,00) e o cliente reenviou o mesmo comprovante
   (status `duplicado` / `data_divergente`). PIX caiu R$ 112,63.
3. **R$ 26,00 do ALVARO COELHO (IMBIU)** — nada a fazer: o PIX do cliente foi de
   R$ 345,00 (comprovante de THIAGO MARIO COLONESE DA SILVA, 08:33) e está fechado por
   R$ 264,00 + R$ 55,00 de fiado e R$ 26,00 de reforço "ALVARO COELHO PAGOU A MAIS".
4. **Retirada de R$ 60,00 em dinheiro de 10:21** ("quitei a mais - mari - albuquerque")
   estava **sem lançamento** e travava o fechamento (regra do dono de 06/11). Ganhou o
   lançamento `c78e1742-482d-42e2-800a-b69360d570d8` no padrão da sangria do app
   (pagar, pago, categoria `Sangria / Retirada`, forma Dinheiro, sem conta, loja
   Teresópolis) e o movimento passou a apontar para ele.

**Fechamento** (`scripts/arquivo/fechar-caixa-tere-2026-12-15.mjs --aplicar`): contado
R$ 2.194,00 = esperado R$ 2.194,00, **diferença 0,00**; caixa fechado em 16/12 06:20:54
(São Paulo). `pix_resolucao`: STOR ONE LTDA R$ 3.082,20 (36 comprovantes) como conta
nossa; **ZL (FERNANDES DA SILVA REPRESENTACAO COMERCIAL SJC LTDA) R$ 502,00 abatido** na
dívida dele (comprovante de Gabriel Portella Sampaio às 17:07); não identificado zero.
Backup e DESFAZER: `docs/registros-banco/2026-12/backup-conserto-caixa-tere-2026-12-15-2026-12-16T09-19-31-246Z.json`
e `...backup-fechar-caixa-tere-2026-12-15-2026-12-16T09-20-54-618Z.json`.

**O que sobrou no PIX (decisão do dono):** o caixa ficou com R$ 3.696,20 lançados contra
R$ 3.584,20 de comprovantes do dia — **R$ 112,00**, que é:
- R$ 113,00 do PIX de 10/12 do JONATHAN MATHEUS VICTORIA DA ROCHA, baixado hoje com
  comprovante de outro dia (o fechamento não aceita comprovante de outro dia); **menos**
- R$ 1,00 da **venda #19276** (BRENO ROBERTO AZEVEDO DE OLIVEIRA FITA): venda de R$ 49,00
  lançada em PIX e comprovante de **R$ 50,00** no grupo. Não mexi: mudar o valor da venda
  ou a baixa daquele dia é decisão do dono.

## Rodada de 15/12/2026 — retirada de R$ 152,00 em PIX no caixa de Petrópolis

**O que o dono pediu:** o fechamento de Petrópolis acusava "Diferença de R$ 152,00 contra o
caixa (comprovante a menos)". O PIX lançado somava R$ 7.899,50 contra R$ 7.747,50 dos
comprovantes do grupo. Ele apontou a origem: R$ 92,00 do fiado #16660, de EVANIR DE SOUZA
(baixa em Compensação às 09:40), e R$ 60,00 do fiado #18654, de BONE VIDEO E INFORMATICA
(baixa em PIX às 17:01) — "lançamos uma venda a mais" — e pediu uma retirada de R$ 152,00
em PIX para o número bater.

**Feito** (`scripts/arquivo/retirada-pix-pet-152-2026-12-15.mjs --aplicar`, caixa
`79c0c226-331d-45f6-a9ac-d4f9af1ce3a3`, aberto 15/12 08:01:38 — Petrópolis): movimento
`5180232c-2eb2-4eb3-b09f-f9c0a43fa3eb`, `retirada`, forma PIX, R$ 152,00, motivo
"Ajuste de PIX — R$ 92,00 (fiado #16660 EVANIR DE SOUZA, baixa em Compensação) + R$ 60,00
(fiado #18654 BONE VIDEO E INFORMATICA) lançados a mais".

**Conferido depois:** PIX lançado no caixa R$ 7.747,50 (R$ 2.220,50 de vendas + R$ 5.679,00
de fiado recebido − R$ 152,00 da retirada) = comprovantes do grupo R$ 7.747,50 → diferença
**0,00**. A gaveta não muda (a RPC `calcular_valor_esperado` só soma dinheiro): segue
R$ 2.337,00 esperado. Backup e DESFAZER:
`docs/registros-banco/2026-12/backup-retirada-pix-pet-152-2026-12-15T21-42-43-144Z.json`.

**O que NÃO foi mexido:** as duas baixas continuam como estão — fiado #16660 (EVANIR DE
SOUZA) pago em Compensação e fiado #18654 (BONE VIDEO E INFORMATICA) pago em PIX. A
retirada é ajuste de conferência do caixa; se essas duas vendas não existem, o certo é
cancelar a venda/estornar a baixa — decisão do dono, não foi feito.


## Rodada de 14/12/2026 — R$ 2.381,00 do ADL lançado como recebimento quando era pagamento

**O que o dono reportou:** "Recebido — PAGAMENTO DE MERCADORIA R$ 2.381,00 — foi lançado
como PIX mas é pagamento de fornecedor, tirar o lançamento como PIX e colocar como
pagamento de mercadoria".

**O que a linha era:** `lancamentos` id `0c6a5374-7077-46ef-b500-5853cf3f7687`,
criada em 14/12/2026 às 08:59:27 (São Paulo) por Mariana Vila Real Castelli —
`tipo = receber` (dinheiro ENTRANDO), categoria Mercadoria, forma PIX, valor e
`valor_pago` R$ 2.381,00, `pessoa_nome = ADL` **sem `pessoa_id`**, `conta_id` nulo,
loja Teresópolis. Virou o movimento de caixa `6bb82783-7ce5-443e-90fa-3ee3118a5bc9`
(`recebimento`, PIX R$ 2.381,00, "Recebido — PAGAMENTO DE MERCADORIA", origem
`financeiro`) no caixa aberto de Teresópolis.

**Estragos (três):**
1. R$ 2.381,00 entrando como RECEITA no resultado — o dinheiro saiu, não entrou;
2. recebimento fantasma de R$ 2.381,00 no caixa aberto de Teresópolis (PIX não é
   gaveta, então o dinheiro contado não mudou — mas o dia ficou com uma entrada
   que nunca existiu, e o "PIX do dia" casaria com extrato errado);
3. a dívida do ADL não abateu, porque a linha não tinha `pessoa_id` — a dívida só
   abate por cadastro (`lib/abater-divida.ts`).

**O que foi feito** (`scripts/arquivo/consertar-pag-mercadoria-2381.mjs`, com
`--aplicar`, backup e DESFAZER):
- apagado o movimento de caixa `6bb82783…`;
- apagada a linha `receber` `0c6a5374…`;
- criada a linha certa `26fb1df2-1c7a-4e63-97fa-2d5c8da51144`: `pagar`, pago
  R$ 2.381,00, categoria Mercadoria, `pessoa_id` do ADL
  (`69d6bb5139449d9509f24978`), PIX, conta **Conta Principal Petrópolis (PagBank)**
  (a mesma do pagamento de R$ 5.196,80 lançado 30 minutos antes), loja Teresópolis,
  `data_pagamento` preservada em 14/12/2026 08:59:27 (São Paulo);
- abatido R$ 2.381,00 pela régua do app (nota mais antiga da loja primeiro):
  `COMPRA MERCADORIA - NOTA 101` R$ 1.357,60 → zerada (status cancelado) e
  `COMPRA MERCADORIA - NOTA 135` R$ 20.523,00 → R$ 19.499,60.
- dívida do ADL: R$ 50.185,61 → **R$ 47.804,61** (exatamente R$ 2.381,00 menos).
- backup: `docs/registros-banco/2026-12/backup-conserto-pag-mercadoria-2381-2026-12-14T15-49-44-857Z.json`.

**Para não repetir (proposta, aguardando o dono):** `lib/validacao-lancamento.ts`
tem `erroCategoriaSoReceita` (categoria de venda numa conta a pagar), mas não o
contrário — categoria de MERCADORIA numa linha de RECEBER passa pelo porteiro.
Travar isso é uma linha, mas muda o formulário do Financeiro, então foi só proposto.

## Rodada de 14/12/2026 (noite) — fechamento de Teresópolis: o PIX de R$ 50,00, o PIX de R$ 7,00 e os R$ 0,22

**O que a loja mandou no grupo (19:54 e 20:02):**
"H2O TATIANA CORREA FLORES tati cell R$ 50,00 14/12/2026 ok — foi lançado nos
comprovantes, foi lançado no sistema e abatido, e não entrou no fechamento de caixa ·
13:59 luiz henrique ricardo R$ 7,00 — lançado no sistema e não tem comprovante na conversa
e nem no grupo · DINHEIRO 2905,22 sistema / 2905,00 gaveta".

**1) PIX de R$ 50,00 da Tati cell — CORRIGIDO.**
O comprovante está no grupo de Teresópolis (12:51:06, TATIANA CORREA FLORES → STOR ONE
LTDA = H2O, cliente reconhecido como `tati cell`). O erro foi na baixa do fiado #18963
às 12:47:40: saiu com forma **Vale Crédito** — gastou R$ 50,00 do crédito da cliente
(créditos `2200ddbb`) e criou a despesa "Vale crédito usado — Tati cell" — em vez de PIX.
Como a baixa era vale-crédito, o R$ 50,00 não entrava no PIX do caixa e o comprovante
ficava sobrando no fechamento.
`scripts/arquivo/consertar-fiado-tati-pix.mjs --aplicar` (backup e DESFAZER):
apagado o uso de crédito `2200ddbb` (saldo da cliente volta de R$ 27,00 para R$ 77,00),
apagada a despesa "Vale crédito usado — Tati cell" (R$ 50,00), fiado #18963 baixado de
novo em PIX pelo RPC `receber_fiado_reais` (R$ 50,00, 12:47:40, conta Conta Principal
Petrópolis) e gravado o recebimento `e1b074dc-328a-4c54-851e-f7c06eba2b95` no caixa
aberto de Teresópolis ("Fiado recebido — Tati cell", PIX, R$ 50,00).
Efeito: o PIX do caixa vai de R$ 8.232,50 para R$ 8.282,50 e casa com o comprovante; no
fechamento o bloco "PIX do dia" abate os R$ 50,00 na nota do H2O (não estava abatido —
os abatimentos do H2O de hoje são outros dois, R$ 654,00 e R$ 6.139,73).
A gaveta não muda: era PIX, não dinheiro.

**2) PIX de R$ 7,00 — é a venda #19106, sem comprovante.**
Venda #19106 (13:59:17, caixa de Teresópolis), cliente luiz henrique ricardo
(`9adf3f86-b413-4289-8979-594d5364c634`, telefone 21920124042), dois itens: R$ 6,20 +
R$ 2,30 = R$ 8,50 com R$ 1,50 de desconto = **R$ 7,00**, paga em PIX (`FP003`). Não existe
comprovante de R$ 7,00 em nenhum dos dois grupos: o único de R$ 7,00 do dia é das 12:58,
do ITOOLS, no grupo de Petrópolis. O dinheiro **não** está na gaveta (a contagem fecha em
R$ 2.905,00 — se esses R$ 7,00 fossem dinheiro a gaveta teria R$ 7,00 a mais), então a
venda está certa e o que falta é só o comprovante: pedir ao cliente. O painel de "PIX sem
comprovante" é aviso, não trava o fechamento.

**3) Diferença de R$ 0,22 na gaveta — diagnosticada, aguardando confirmação.**
O dinheiro esperado é R$ 2.905,22: troco R$ 200,00 + vendas em dinheiro R$ 165,00 +
fiado recebido em dinheiro R$ 2.540,22. No dia, **um único lançamento em dinheiro tem
centavos**: a baixa do fiado #18550 do ELMO TELLES MACHADO AMMCELL, às 14:53:04, gravada
como **R$ 119,22** (movimento `ededf047-7404-42c5-b5d6-07658c96d54a`), num fiado de
R$ 155,00. Todo o resto é redondo e a gaveta contada deu redondo R$ 2.905,00 — ou seja,
os R$ 0,22 vêm desse lançamento.
`scripts/arquivo/ajustar-fiado-elmo-119.mjs` (dry-run; só grava com `--aplicar`) ajusta
R$ 119,22 → R$ 119,00: o esperado cai para R$ 2.905,00 e o caixa fecha sem divergência, e
o que o ELMO deve no fiado vai de R$ 35,78 para R$ 36,00. **Não foi aplicado**: mudar o
valor pago de um cliente exige o ELMO confirmar que pagou R$ 119,00. Se ele confirmar que
foi R$ 119,22, o fechamento fecha com R$ 0,22 de falta e está certo assim.

**Caixa de Teresópolis segue aberto** (aberto 07:53:44, troco R$ 200,00).

## Rodada de 14/12/2026 (fechamento) — caixa de Teresópolis fechado

**Ordem do dono:** "se já resolveu pode fechar o caixa" (depois do conserto do PIX de
R$ 50,00 da Tati cell).

**Fechado pelo caminho do `fecharCaixa`** (`scripts/arquivo/fechar-caixa-tere-2026-12-14.mjs`,
com backup e DESFAZER): esperado R$ 2.905,22 · contado pela loja **R$ 2.905,00** ·
divergência **R$ 0,22** (registrada em `obs_fechamento`, origem na baixa de R$ 119,22 do
ELMO — ver a rodada acima). Caixa `c98bee9f`, aberto 07:53:44, fechado 14/12 20:56:02
(São Paulo). Nenhum caixa aberto em Teresópolis depois disso. A trava de retirada em
dinheiro sem destino passou (zero linhas).

**PIX do dia gravado em `caixas.pix_resolucao`:**
- **STOR ONE LTDA R$ 7.570,00** (35 comprovantes) → **conta nossa**, não abate. A conta
  única (Conta Principal Petrópolis / PagBank) está cadastrada com a chave
  `67.262.680/0001-92 · STOR ONE LTDA` (desde 25/11, ver `docs/mapa/contas-e-pix.md`), e
  por isso o PIX que o cliente manda nessa chave é dinheiro nosso — é a mesma leitura dos
  dois fechamentos de Petrópolis de hoje (R$ 6.793,73 e R$ 654,00 também como conta
  própria). **Consequência a saber:** os R$ 50,00 da Tati cell (e os outros R$ 7.520,00 do
  dia) NÃO abateram a nota do H2O — a dívida do H2O continua R$ 35.840,40 em aberto.
- **FOUR GLASSES COMERCIO LTDA R$ 1.132,00** (6 comprovantes) → abatido como crédito
  (a empresa não tem conta a pagar em aberto; o abatimento virou linha negativa
  `03959c72-d383-4c07-a524-6a196331c5f2`). Somando as linhas de crédito que já existiam
  (R$ 3.373,10 e R$ 1.823,70 de 12/12 e R$ 103,00 de hoje em Petrópolis), o crédito com a
  FOUR GLASSES está em **R$ 6.431,80**.
- Não identificado: zero.

**Dois pontos para o dono decidir (não mexidos):**
1. O "PIX do dia" de Teresópolis está apontando para a chave da **FOUR GLASSES**
   (`70.132.111/0001-37`, trocado por Mariana Vila Real Castelli às 10:29 de 14/12) e o de
   Petrópolis para a **H2O** (10:24). Como a conta única está cadastrada sob a chave da
   STOR ONE, mandar cliente para FOUR GLASSES faz o dinheiro virar crédito com ela
   (R$ 6.431,80 acumulados) em vez de encostar na conta.
2. Se o PIX que os clientes mandaram para a STOR ONE (R$ 7.570,00 hoje em Teresópolis)
   tinha que abater a dívida do H2O, aí a chave da conta e a chave do fornecedor não podem
   ser a mesma — é decisão do dono.

## Rodada de 12/12/2026 — PDV não abria (rascunho de outra loja travava a tela)

**O que o dono reportou:** no PDV de Teresópolis a tela ficou presa com a faixa
"Não foi possível recuperar o rascunho. Preserve esta aba e confirme o atendimento
antes de continuar" e o PDV não abria.

**Causa (duas, uma em cima da outra):**
1. O rascunho do PDV mora no `sessionStorage` da aba, numa chave por operador, e
   guarda o campo `lojaId`. Desde 09/12/2026 o PDV só enxerga a loja ATIVA do
   seletor do topo (`app/painel/pdv/page.tsx` filtra `lojasVisiveis`). Rascunho de
   Teresópolis aberto com Petrópolis ativa não passava na conferência
   `lojas.some(l => l.id === r.lojaId)` — virava "Rascunho inválido" mesmo estando
   íntegro.
2. O `catch` que tratava isso mostrava a mensagem e **parava ali**, sem marcar o
   rascunho como pronto. Sem `rascunhoPronto` a tela ficava no carregando para
   sempre: o PDV não abria e não havia botão para seguir. O mesmo acontecia quando
   a checagem de sessão falhava.

**Correção na raiz** (`app/painel/pdv/rascunho.ts`, `PDVClient.tsx`, `pdv-tipos.ts`,
`page.tsx`):
- A chave do rascunho passou a levar a loja: `pdv_rascunho_v1:<usuário>:<loja>`.
  Cada loja tem o seu rascunho guardado; trocar de loja e voltar devolve o
  atendimento daquela loja. Rascunho de outra loja não é lido na loja errada —
  carrinho, depósito e tabela de preço são da loja em que a venda vai sair.
- A chave antiga (uma só, sem loja) é lida e migrada: restaura se a loja dela está
  na tela; se não está, aparece o nome da loja ("Há um atendimento guardado em
  Teresópolis — troque para essa loja no seletor do topo que ele volta sozinho") e
  o rascunho fica intacto.
- Com mais de uma loja na tela (master), volta o rascunho mexido por último
  (`atualizadoEm` no rascunho).
- Rascunho ilegível não trava mais: a tela abre com carrinho limpo, avisa, e o texto
  cru fica copiado em `<chave>:nao_lido`. A checagem de sessão que falha também
  solta a tela.
- Verificação: `test/rascunho-pdv.test.ts` (8 testes, na lista do `test:logica`).

**Se acontecer de novo antes do deploy:** fechar a aba e abrir outra. O rascunho
mora no `sessionStorage` da aba, então aba nova = PDV abre limpo.

## Rodada de 10/12/2026 — PIX do dia por loja + bot de Teresópolis

**O que o dono pediu:** poder trocar a chave PIX que o bot manda, por loja, quantas
vezes precisar no dia — porque há dias em que o dinheiro precisa cobrir a folha da
loja e dias em que precisa ir direto para o fornecedor (Teresópolis deve R$ 30.000,00
para a H2O, por exemplo). Cada loja tem o seu número logado no bot e tudo (crédito,
débito, dívida) é da loja daquele número.

**Menu (novo):** Financeiro → Contas → cartão **"PIX do dia"**, um seletor por loja
listando as contas daquela loja com chave e as chaves de fornecedor cadastradas
(`pessoa_chaves_pix`). Mostra a chave valendo, quem trocou e quando. A opção "conta
da loja (padrão)" apaga a escolha. Permissão: Financeiro (gerente ou master).
Grava em `configuracoes`, chave `pix_do_dia:<loja_id>` — **sem migration**, então
funciona no deploy normal. A chave em si é lida do cadastro na hora de responder.
Arquivos: `lib/pix-do-dia-bot.ts`, `app/painel/contas/page.tsx`,
`app/painel/contas/actions.ts`.

**Bot:** `bot-whatsapp/lib/respostas.mjs` passou a ler o PIX do dia (cache 60s) e
só cai na conta da loja quando não há escolha ou quando a escolha não resolve mais
(conta/chave apagada), com aviso no log. Provado com a chave da H2O: o bot de
Teresópolis respondeu `67.262.680/0001-92 · STOR ONE LTD` no lugar da conta da
loja. Teste da configuração foi apagado depois.

**Segundo bot no ar:** `tecnocell-bot-teresopolis` (mesmo código, `auth_teresopolis`,
trava e prova de vida próprias, `BOT_WHATSAPP_NUMERO=21977140068`). O bot confere o
número logado e grava alerta se não for o da loja. `monitor.mjs` agora vigia os dois
apps (`heartbeat_<loja>.txt`). Pendente: **escanear o QR de Teresópolis** com o
celular (21) 97714-0068.

**Cuidado que ficou registrado:** apontar para fornecedor não põe dinheiro na conta
da loja. O abatimento da dívida acontece só no fechamento do caixa, lendo o
comprovante que chega no grupo do Telegram da loja. PIX sem comprovante no grupo vira
falta de caixa.

## Rodada de 10/12/2026 — promoção de VENDA CASADA (cabo 12438 + carregador 12464)

**Pedido do dono:** ativar, nas duas lojas, uma promoção de venda casada do
CABO USB TIPO C (cód 12438, MD-13477) com o CARREGADOR CAR271A (cód 12464) —
**R$ 19,00 o par** e **R$ 18,70 o par a partir de 10 pares**.

**O que faltava no app:** não existia tipo de promoção de conjunto. Todo tipo da
tela Promoções é por produto (preço direto, faixas de unidade, leve/pague, acima
de X). O dono confirmou que o preço é do PAR e que "10 itens" são 10 pares
(10 cabos + 10 carregadores).

**O que foi feito (código, sem migration):** `promocoes.tipo = 'venda_casada'`.
A faixa em `faixas_promocao` é o preço do CONJUNTO; os produtos do conjunto são
as linhas de `itens_promocao`. Conjunto completo = menor quantidade entre os
produtos; desconto rateado por linha proporcional ao preço, com a sobra do
arredondamento na última linha. A revisão independente achou dois furos e os dois
foram fechados: desconto manual (ou outra promoção fixada) numa linha do grupo
derrubava o rateio e deixava o par abaixo do preço do conjunto — agora o conjunto
é feito ou não é feito (`comboVigente`), e um conjunto só por carrinho. Detalhe
em `docs/mapa/brindes-de-campanha.md` (seção "Venda casada"). Teste:
`test/venda-casada.test.ts` (16 testes, no `test:logica`). `npm run verificar` = 0.

**Estado (14/12/2026): no ar.** Commit `9d77c957` fechou a implementação que o
commit anterior tinha levado pela metade (o PDV já importava `comboVigente` e o
`package.json` já pedia o teste, mas a função e o teste não estavam no
repositório — a `main` não compilava e o deploy dava erro). Deploy da Vercel
ficou Ready. A promoção foi criada no banco por
`node scripts/criar-promocao-venda-casada.mjs`: nome
"CABO + CARREGADOR — VENDA CASADA", tipo `venda_casada`, desde 14/12, sem data
fim, ativa, faixas 1 conjunto = R$ 19,00 e 10 conjuntos = R$ 18,70, sem
restrição de tabela (vale nas duas lojas). Conferido na produção pelo PDV: com
1 cabo 12438 + 1 carregador 12464 o subtotal é R$ 23,80 e o total R$ 19,00.

**Sobreposição com a RESSACA DE BLACK FRIDAY — DECIDIDO em 14/12/2026:** as
duas promoções convivem. A RESSACA (ativa desde 03/12, sem data fim) continua
pegando os dois produtos — cabo R$ 2,00 e carregador R$ 17,00 — **até o estoque
acabar ou até o dono encerrar**. Ordem do dono: não desativar, não tirar os dois
produtos de lá. Abaixo de 10 pares o par fica em R$ 19,00 pelas duas; a partir
de 10 pares a venda casada ganha (R$ 18,70).

**Estoque:** a remessa TED908 (100 cabos de TERESÓPOLIS LOJA para PETRÓPOLIS
LOJA) foi recebida. Em 14/12: cabo 12438 com 92 em PETRÓPOLIS LOJA e 172 em
TERESÓPOLIS LOJA; carregador 12464 com 426 e 265.

## Rodada de 08/12/2026 — bot WhatsApp de atendimento: quedas na raiz + respostas por regra

**O que estava acontecendo:** o PM2 rodava `bot-whatsapp/pix.mjs` (bot mínimo, só
chave PIX) mas a pasta `bot-whatsapp/data/auth_petropolis` estava **vazia** desde
30/11 — sem credencial o bot não conecta sozinho, só gera QR e espera. No log de
erro não havia **nenhuma** linha `conectado como` entre 26/11 e 08/12: 7.625
eventos `440` (connectionReplaced) e 4.681 de `405`, alternando com 408 de
pareamento. Ou seja: dias de bot mudo, com `heartbeat.txt` parado em 25/11.

**Causa raiz (três defeitos somados):**

1. **Apagava a credencial em recusa transitória.** A lista de "sessão morreu"
   era 401/405/409/412/440/500. Só o **401** significa vínculo encerrado; 440 é
   outra conexão com o mesmo vínculo entrando, 405 é handshake recusado, 500 é
   falha de stream. Apagar nesses casos é o que deixava o número sem sessão e o
   bot pedindo QR para sempre. (O mesmo raciocínio já tinha sido corrigido só no
   500, em 25/11; os outros continuaram apagando.)
2. **Dois processos na mesma pasta de sessão.** `pm2-resurrect.cmd` voltou para a
   pasta Startup do Windows em 29/11 e restaurava dump do PM2; no arranque
   seguinte conviviam duas cópias na mesma `auth_petropolis` → cada uma derrubava
   a outra em série (440) e a que subia por cima apagava a credencial. É a mesma
   mina do `Bad MAC` de 25/11, reintroduzida.
3. **Vazamento de conferidor de websocket:** o `setInterval` de saúde nascia
   dentro de `iniciaSessao()` e nunca era limpo — cada reconexão deixava mais um
   timer de 60 s vivo, e cada timer podia abrir outra sessão (mais 440).

**O que mudou no código:** `bot-whatsapp/pix.mjs` saiu; entrou
`bot-whatsapp/atendimento.mjs` (mesma função: só responde PIX, silêncio em todo
o resto) com a sessão refeita:

- **Só o 401 limpa a credencial.** 440 espera 1 min e dobra até 30 min; os outros
  códigos começam em 15 s, dobrando até 30 min — sempre com a MESMA credencial.
- **Trava de instância** (`data/bot-<loja>.lock`, com PID): segunda cópia na mesma
  sessão **recusa subir** em vez de derrubar a primeira (testado).
- **Um** conferidor de websocket por processo; heartbeat batido também durante o
  backoff (espera de propósito não é travamento).
- Perda de sessão, ban (403) ou 8 quedas seguidas gravam aviso em
  `data/ALERTA-<loja>.txt` — bot mudo deixa de ser indistinguível de bot
  funcionando.
- `--parear` é a forma explícita de pedir QR novo (limpa a credencial de
  propósito), no lugar de apagar arquivo na mão.
- `testa-qr.mjs` removido: era um segundo pareamento na mesma pasta de sessão, a
  própria causa do 440.

**Respostas por regra:** todas as respostas moram em `bot-whatsapp/lib/respostas.mjs`,
numa lista `REGRAS` (nome, `casa(texto)`, `resposta()`). Hoje há **uma** regra,
`pix`. Acrescentar horário, endereço, garantia etc. é acrescentar um item na
lista — nada mais. Teste: `node --test bot-whatsapp/lib/respostas.test.mjs`.

**PM2:** `ecosystem.config.cjs` voltou a ter `autorestart` (com `restart_delay` e
backoff exponencial) e ganhou o app `tecnocell-bot-monitor` (vigia que reinicia
quando o heartbeat passa de 20 min). A decisão de 30/09 de "sem restart e sem
vigia" valia quando reiniciar significava apagar credencial e pedir QR — não vale
mais. O `pm2-resurrect.cmd` foi **apagado** da pasta Startup; sobrou só
`TecnoCell-Bot.bat`, que roda `pm2 start ecosystem.config.cjs` + `pm2 save`.
Dump salvo com os dois apps.

**Verificação:** `npm run verificar` exit 0 (o gate agora inclui `test:bot`, 17/17
testes do bot). Trava de instância testada na prática (segunda cópia recusada).
Bot no ar em modo pareamento, QR e página `data/QR-bot-petropolis.html` sendo
regravados, e **11 min sem restart** durante o pareamento. Detalhe que custou uma
tarde: o timer de reconexão NÃO pode ser `unref`. Sem ele o event loop esvazia
quando o socket de pareamento fecha (408, ~161 s), o processo sai com código 0 e o
PM2 entra em loop de restart — foram 75 restarts com o bot nunca ficando vivo o
bastante para alguém escanear o QR.

**Pendente (passo do dono):** escanear o QR com o celular do WhatsApp da loja
Petrópolis, (24) 9826-6051 — WhatsApp → Aparelhos conectados → Conectar um
aparelho — abrindo `C:\Users\usuario\tecnocell-cloud\bot-whatsapp\data\QR-bot-petropolis.html`.
Depois testar: `qual o pix?` responde a chave; `quanto custa a tela do g20?` fica
em silêncio.

**Teresópolis continua sem bot.** O mínimo serve as duas lojas (a chave sai da
conta bancária da loja), mas exige um segundo processo com nome próprio no PM2
(`tecnocell-bot-teresopolis`) e `auth_teresopolis`. Falta conferir se a chave da
conta de Teresópolis (`ARQUIVADA — PagBank Teresópolis`) ainda é a que recebe.

## Rodada de 04/12/2026 — bloqueio de cliente + corte de clientes

**No ar (`1a628ce7`, deploy da Vercel conferido em produção):** cliente com
`pessoas.bloqueado_venda` não compra. O PDV mostra tarja vermelha com o motivo e pede a
**senha de liberação** (a mesma das devoluções, hash em `configuracoes`); a trava vale no
servidor (`finalizarVenda`), antes de qualquer gravação e também no caminho do pedido do
app. Faturamento pela tela Pedidos recusa cliente bloqueado (faturar pelo PDV). Cada
liberação fica em `bloqueios_liberados` (quem, loja, venda). `nao_vender` continua só
avisando. Migration `2026-12-04-cliente-bloqueado-venda.sql` **aplicada no Editor**
(coluna e tabela existem). A aba Configurações ganhou o botão **Testar a senha**.
Teste: `test/bloqueio-venda.test.ts`.

**Bloqueados agora (3, com motivo na ficha):** ICONE CELULARES (fiado vencido há 83
dias, R$ 144,50), VIDEO SAT S/C LTDA (71 dias, R$ 103,50) e DR.CELL (fiado vencido há
74 dias, R$ 80,00). Backup + DESFAZER em
`docs/registros-banco/bloqueio-clientes-*.json`.

**Corte de clientes (relatório):** `docs/registros/2026-12/corte-clientes-2026-12.pdf`
(+ um PDF por loja e a tabela cruzada em CSV). Ferramentas: `scripts/lucro-por-cliente.mjs
--corte --cruzado`, `scripts/pdf-corte-clientes.mjs`, `scripts/doc-corte-clientes.mjs`,
`scripts/auditar-cliente.mjs`, `scripts/bloquear-cliente.mjs`.

**Religação das vendas órfãs — FEITA (801 vendas, R$ 81.077,54).** Eram 1.340 vendas sem
cliente (`pessoa_id` nulo); 801 casavam com um cadastro pelo nome escrito na observação
("Cliente: FULANO | Importado SIGE") e foram religadas com
`scripts/religar-vendas-sem-cliente.mjs` (backup + DESFAZER em
`docs/registros-banco/religar-vendas-*.json`). **Não mexe em dinheiro:** o script grava só
`vendas.pessoa_id` — valor, pagamento, caixa, lançamento, estoque e custo ficam idênticos.
Conferido antes de aplicar: das 23 notas dessas vendas, nenhuma estava sem dono e não há
crédito de cliente ligado a elas, então nenhuma dívida "nasce" e nenhum saldo de vale muda.
Mudam os relatórios POR CLIENTE: TRICELL 16 DE MARÇO foi de 185 para 731 vendas (lucro
R$ 3.069 → R$ 23.952); DR.CELL de 3 para 19. Sobram 539 vendas sem cliente (447 com nome
que não existe em cadastro nenhum, 23 genéricas tipo "consumidor"/"duplicado", 69 sem nome).
Os PDFs do corte foram regerados depois disso. **Refazer o cruzamento quando quiser**:
`node scripts/lucro-por-cliente.mjs --corte --cruzado --json=...`.

## Rodada de 01/12/2026 — bot do estorno fechado

Detalhe completo em `docs/registros/2026-12/bot-estorno-melhorias.md`. Resumo:

- **Print com dois comprovantes** deixou de perder um: cada comprovante da imagem
  vira linha própria (`pix_saidas.ordem`). O **cartão da devolução em foto** deixou
  de virar PIX inventado.
- **Nome do cliente**: o robô passou a ler `pessoa_chaves_pix.favorecido` — print com
  o nome da conta que recebeu casa com o nome do cadastro.
- **Duplicado**: qualquer linha já ligada com o mesmo ID E2E é repetição (antes
  filtrava `status='conciliado'` e o robô, que grava `'casado'`, deixava passar).
- **Reenvio** de print que não casou é relido; o **vigia diário** que mandava lista de
  "sem comprovante" foi removido (rota, lib, cron e testes).
- **Travas na devolução** (o erro não acontece mais, não só é explicado): venda gêmea
  (mesma cliente, mesmo valor, 3 dias) exige confirmação da venda; venda que recebeu
  dinheiro ou tem fiado quitado não aceita "cancelou fiado"/"sem reembolso".
- **`data_pagamento` com dia errado**: a conta de devolução nascia com 21h do dia
  anterior (DATE em coluna timestamptz). 20 contas consertadas +
  `supabase/migrations/2026-12-01-data-pagamento-meio-dia.sql` (trigger, provado em
  `e2e/data-pagamento-meio-dia-pglite.cjs`). **Falta colar esse SQL no Editor.**
- Caixa de 29/11, 30/11 e 01/12 conferidos depois das mudanças: batem, diferença R$ 0,00.

## Rodada de 27/11/2026 (manhã) — campanha Black Friday

- **Preços da campanha** lançados na aba Promoções, sem tocar em `produtos.preco`: 7 itens em
  `valor_direto` (18, 35, 42, 30, 60, 93, 250) e 2 `progressivo` para os cabos 12439 (10 un =
  R$ 23,00) e 12552 (10 un = R$ 55,00). Janela 27/11/2026 a 27/11/2026. Script:
  `scripts/criar-promocao-black-tecblack.mjs` (idempotente).
- **Brinde novo no PDV** (era o que não existia): tela → película do mesmo modelo a R$ 0,00 e
  brinde único acima de R$ 500 (Smart Ring 12233, **1 unidade em estoque, uma vez na
  campanha**). Regra, telas e limites em `docs/mapa/brindes-de-campanha.md`.
- **Migration aplicada no SQL Editor pelo dono**: `supabase/migrations/2026-11-27-black-brinde.sql`
  (`itens_venda.brinde` + `brindes_concedidos`). Conferido por leitura no banco.
- Revisão independente em três rodadas fechou dois furos antes do deploy (preço negativo
  virando brinde; várias películas por tela) e mais dois (linha duplicada a R$ 0,00 fora da
  trava de custo; reserva de brinde órfã).
- **Deploy autorizado por instrução direta do dono nesta sessão** ("pode commitar e subir"),
  sem palavra-chave de deploy. Fica registrado aqui por ser mudança de banco/PDV.

## Rodada de 28/11/2026 (noite) — H2O R$ 609,60, regra de cadastro e folha duplicada

- **H2O R$ 609,60 (por ID 33.606,62 × por nome 32.997,02) é DUPLICATA, não pagamento duplo.**
  O PIX do cliente foi abatido no fechamento de caixa de Teresópolis em 27/11 21:41 (`caixas.pix_resolucao`:
  H2O resolvido 609,60, abatido 609,60, crédito 0, 5 comprovantes — abateu a Nota 138). Seis minutos
  depois (21:47) lançaram à mão "PAGAMENTO DE MERCADORIA 609,60" com o nome digitado **"h2o" minúsculo**;
  a busca de cadastro é exata (case-sensitive), não achou a ficha, não abateu nota e o valor virou o
  crédito fantasma `682865cc` (−609,60, pendente, sem `pessoa_id`). Gêmeo de 26/11: fechamento resolveu
  612,00 pra H2O e 11 min depois entrou manual "PAGAMENTO DE MERCADORIA 612,00" (`63da603a`).
  Dívida real da H2O = **R$ 33.606,62** (17.172,80 + 24.462,39 + 215,00 − 37,82 − 6.897,75 − 1.293,00 − 15,00).
  Correção pendente de "passa": cancelar `5c2a54e6` + apagar `682865cc` + cancelar `63da603a`, com backup.
- **Regra pedida pelo dono (faz sentido; não implementada ainda):** dinheiro que entra/sai e cita nome
  só existe com **cadastro**. Nome que não resolve ficha → recusa ("cadastre primeiro"); busca ignora
  maiúscula/acento; abatimento de dívida só por `pessoa_id`; trava no banco recusa linha `pagar`/`receber`
  com nome e sem cadastro. Executar depois do conserto do caso H2O.
- **Salários de novembro duplicados (Gerar folha × manual):** Leticia, Rodrigo e Vitória com
  1.621 ×2 (28/11 gerada + 30/11 manual); Maria Julia com 700 ×2 (28/11 pago + 30/11 pendente);
  Isabella resolvida (pago 28/11 = 1.726,02; bruto 1.870 − INSS 143,99, INSS pago em linha
  separada de Impostos). João Vítor: 2.150 (28/11) + complemento 110 (30/11, "2.040 adiantados
  no mês") — verificar adiantamentos antes de mexer. Correção pendente de "passa": cancelar as
  4 pendentes de 30/11 (backup). **Feito em 28/11:** as 3 duplicatas de Tere (salario-leticia/
  rodrigo/vitoria-2026-11, linhas manuais de 30/10 22:42 com venc 30/11) foram **apagadas**
  com backup (`docs/registros-banco/2026-11/deletar-duplicatas-salario-tere-*.json`); ficaram
  as de 28/11. A Pagar (Salários nov Tere) caiu de 10.266,00 para **5.403,00**; o total
  "pagar pendente nov" (2 lojas) caiu de 123.430,86 para **118.567,86** (−R$ 4.863).
  **Causa raiz corrigida no código:** `gerarFolha` agora olha o MÊS do vencimento
  (`lib/folha.ts` — soma das linhas Salários do mês ≥ salário do cadastro = mês coberto;
  semanais/adiantamentos parciais não bloqueiam; VT entra na soma porque é categoria
  Salários). Teste `test/gerar-folha.test.ts` (5/5).
- **Regra de valor da folha (dono):** conta do funcionário nasce no **líquido**; INSS/FGTS em linha
  separada. Hoje "Gerar folha" usa o valor cru de `perfis.salario` (bruto).
- **Tela:** "Marcar pago" pede só a **forma** (conta resolvida pela forma: PIX → banco da loja,
  Dinheiro → cofre); a lista mostra linhas pagas por padrão — depois de dar baixa a linha
  continua na tela com etiqueta "Pago" (parece que "voltou"). **Corrigido no mesmo dia:** a
  baixa volta pra mesma tela filtrada com aviso verde de confirmação (`?msg=`), e as abas
  **A Receber/A Pagar agora abrem com `status=pendente`** — mostram só o que falta pagar/receber;
  o filtro "pendente" passou a excluir cancelado (762 canceladas de nov/2026 entravam como
  conta a pagar). O histórico (pago/cancelado) fica em "Todos" ou no filtro Status. Links das
  abas em `lib/abas-financeiro.ts`; teste `test/filtros-financeiro.test.ts` (5/5 verdes).

## Rodada de 29/11/2026 (domingo, loja fechada) — limpeza do crédito fantasma da H2O

- **Crédito fantasma da H2O fechado.** As três linhas de 26–27/11 que contavam o mesmo
  PIX duas vezes foram **canceladas** (`status = 'cancelado'`), uma por uma, com backup
  integral em `docs/registros-banco/2026-11/backup-h2o-credito-fantasma-20261129-193110.json`:
  - `63da603a` 612,00 (duplicata manual de 26/11)
  - `5c2a54e6` 609,60 (duplicata manual de 27/11)
  - `682865cc` −609,60 (o crédito fantasma que nasceu junto)
  Nenhuma movimentação de caixa estava ligada a elas, então o conserto foi só em
  `lancamentos`. `historico_pagamentos` das três foi preservado.
- **Conferido com o script oficial** (`node --env-file=.env.local scripts/conferir-divida-fornecedor.mjs`):
  H2O **por ID R$ 33.472,62 = por NOME R$ 33.472,62, diferença R$ 0,00**. Antes da
  correção a leitura por nome mostrava R$ 612,00 a mais. Continua com **3 linhas
  pendentes sem cadastro**, que são do caso "nome sem ficha" (regra do cadastro
  obrigatório, ainda não implementada).
- **Folhas duplicadas de 30/11: já não existiam.** Conferido linha por linha —
  14 pessoas com salário em novembro, **nenhuma linha cheia repetida**. O que aparece
  repetido são os pagamentos semanais (mesma pessoa, mesmo valor, 5× no mês), que é o
  combinado. A pendência de 28/11 está encerrada; não reabrir sem novo fato.
- Efeito no número: o "já pago" da H2O caiu R$ 609,60 (de 373.901,35 para 373.291,75)
  e a dívida não mudou (o par de 609,60 se anulava).

## ESTADO ATUAL — leia isto antes de qualquer outra coisa

**Onde a gente está:** o mês **ainda está aberto** (fecha em **30/11**) e falta a contagem de
estoque. Os números abaixo são **parciais até 23/11** — não são o fechamento. O resultado
parcial é de **−R$ 50.405**, e no ritmo de venda atual (R$ 19.973/dia em 18 dias abertos,
margem 21,7%) o mês deve fechar em **torno de −R$ 25 mil**. A alavanca nos dias que restam
não é vender mais, é **devolver menos**: cada R$ 1 de devolução evitada vira R$ 1 no
resultado (o custo da peça já está contado).

### Os números de novembro (as duas lojas, lojas fechadas)

| | Petrópolis | Teresópolis |
|---|---|---|
| Venda bruta | R$ 202.722,08 | R$ 178.026,67 |
| (−) Devoluções (sai da receita) | − R$ 47.739,62 | − R$ 44.630,57 |
| Receita líquida | R$ 154.982,46 | R$ 133.396,10 |
| Custo das peças (bruto) | − R$ 146.625,31 | − R$ 126.124,73 |
| (+) Custo devolvido (peça voltou) | R$ 25.303,06 | R$ 21.560,10 |
| Custo líquido | − R$ 121.322,25 | − R$ 104.564,63 |
| Lucro bruto | R$ 33.660,21 | R$ 28.831,47 |
| (−) Despesas | − R$ 76.593,53 | − R$ 36.610,02 |
| **Resultado** | **− R$ 42.933,32** | **− R$ 7.778,55** |

Conferência do dono (pedida por ele, fechada em 23/11): **entrada de pagamentos × saída de
itens** → R$ 380.675,02 × R$ 380.748,75 = diferença de **R$ 73,73 (0,02%)**. A venda fecha.
Rode com `scripts/conferir-conta-do-dono.mjs 2026-11` (também imprime o balanço:
prateleira R$ 490.112 a custo · fiado a receber R$ 41.191 · deve fornecedor R$ 144.624 ·
outras contas R$ 97.635 · vale-crédito a honrar R$ 5.297).

### O que foi corrigido hoje (e está no ar)

1. **DRE da devolução** — receita só cai quando o dinheiro/crédito voltou; custo só volta
   quando a peça voltou ao estoque; custo travado na venda. A conta aparece aberta na tela
   (bruta → devolução → líquida) com a quebra **por motivo** (fiado cancelado, vale-crédito,
   dinheiro/PIX, sem reembolso). Commits `2f4507b`, `a49de14`, `1f3bb28`, `81444ab`.
2. **Vale-crédito dobrado** (36 em vez de 18) — paginação sem ordem; `fetchAll` deduplica.
3. **Estorno fora da tela** inflava o vale do PDV — consertado + `buscarSaldoCredito`
   resolve a loja pelo crédito.
4. **Hora do pagamento** gravada como data (pagamento de segunda aparecia no domingo) —
   migrations aplicadas + 2.552 horas recuperadas.
5. **Desfazer recebimento do PDV** funcionando (mesmo dia + caixa aberto + vínculo).
6. **Botão “Avaria · não vende”** na devolução.
7. **Peça quebrada**: baixa como perda lança despesa “Perda: produto” automaticamente.
8. **Conferência por mês**: nenhum conferente traz mais conta de mês fechado.
9. **Quadro na tela de Fechamento do Mês** (24/11; pele Mosaic + grade uniforme em 25/11) —
   grade de caixas do MESMO tamanho, em fileiras iguais: fileira 1 com os 4 KPIs (Resultado,
   Entrou, Saiu, Em mãos); fileira 2 com gráfico Entradas × saídas por semana, Resultado (DRE
   aberto + link), **Agir agora** e **Hoje**; fileira 3 com Tenho, Devo, Descontos e Comparação;
   fileira 4 com Fechar o mês e Resumo (2 caixas iguais). Nenhum texto solto fora de caixa.
   Indicadores (sobra de caixa, livre para retirar, consignado, perdas, trocas, estoque
   consumido) ficam em "Ver detalhes". Mesma régua do DRE de Relatórios (`lib/dre.ts` — a fórmula
   mora em um lugar só; testes em `test/logica.test.ts`). Conferido ao centavo contra a tela de
   Relatórios (Petrópolis: resultado idêntico nos dois lugares). Referência do dono: Cruip
   **Mosaic**, com a estrutura de atalhos do Omie; o dono pediu grade uniforme (sem caixa
   comprida ao lado de caixa pequena e sem texto solto).
10. **Painel financeiro (módulo novo, 25/11)** — protótipo aprovado pelo dono implementado em
   `/painel/painel-financeiro`, com as 3 telas (Início · Metas · Nova movimentação) nos tokens
   dele (fundo creme #F7F3EA, tinta #1F1B3A, verde-menta/coral/azul/amarelo, cartão com contorno
   e sombra sólida). Início lê saldo das contas (fonte única `lib/saldos-contas`), Entrou/Saiu
   do período escolhido (mesma régua do Fechamento), contas a vencer (lançamentos pendentes) e
   últimas movimentações. **Pagar/Receber reutiliza o `marcarPago` do Financeiro** (travas de
   caixa/nota/mês fechado) e volta para o painel via `_voltar`. **Nova movimentação** grava
   lançamento pago com travas (valor, mês fechado, conta pela forma). **Metas de poupança** são
   tabelas novas (`metas_poupanca`, `aportes_poupanca`) — migração
   `2026-11-25-painel-financeiro-metas-poupanca.sql`, **aplicada em 25/11**; mais a coluna
   `escopo` (`2026-11-25-metas-poupanca-escopo.sql`, também aplicada). Guardar desconta do
   "Tenho agora" (reserva) e registra aporte.
11. **Aba Particular vira painel divertido (25/11)** — `/painel/particular` em tela cheia, com
   a estrutura do protótipo divertido aprovado e **cores na paleta do app** (Tenho agora azul
   #1B6CA8 · Entrou emerald · Saiu rose · Sobrou sky · Dica em laranja #F47920). Início (Não
   esqueça! com **Paguei!** sem tocar no caixa da loja, barras, O que aconteceu), **Meus potinhos**
   (potes pessoais, `escopo='pessoal'`, sem formulário de criação a pedido do dono) e **Anotar
   dinheiro**. O painel financeiro adulto saiu do menu (código fica). Potes iniciais entram pela
   migração `2026-11-25-potes-pessoais-iniciais.sql` (Meta do mês 55.000 · Reserva 20.000 ·
   Equipamentos 10.000, guardado zero) — **aplicar no SQL Editor**; sem ela, Meus potinhos fica vazio.
12. **Monitoramento de erros no ar (25/11, autorizado pelo dono)** — `AlertaErros` (aviso discreto
   no canto do master), `MonitorErros` no layout raiz, rotas `/api/erros[/novos]` e
   `/api/vigia/erros` (cron de 10 min no `vercel.json`), lista em Saúde do sistema e testes
   (`test/erros.test.ts`, `test/vigia-erros.test.ts`, 15 passando). Foi trabalho de outro agente;
   entrou no commit só com a autorização do dono porque os arquivos estavam fora do repositório e
   o build da Vercel quebrava ("Module not found: @/components/AlertaErros").

### O que falta — SÓ ISTO

1. **Fechar novembro** (Fechamento do Mês) — ação do dono. Os números acima são os que vão
   congelar.
2. **Comparar a dívida do fornecedor** (R$ 144.623,57) com o extrato do fornecedor
   (H2O/ADL/INOVA de novembro) — é a única ponta que a conta do app não prova sozinha.
3. **Contas particulares**: lançar as do mês na aba `/painel/particular` (as 3 antigas já
   foram migradas, R$ 2.096,47).
4. **Aba Particular / potes**: recurso REMOVIDO do app em 25/11 (a pedido do dono) — as tabelas
   `metas_poupanca`/`aportes_poupanca` continuam no banco, invisíveis. Não há migração a colar.

5. **Devolução paga fora do app (estorno do WhatsApp)** — tipo novo "Fora do app (WhatsApp)" em
   Devoluções (commits `4a6eb59` e `95b5f31`): grava a saída como PAGA, não mexe em gaveta nem em
   conta e não pede senha. Testado de ponta a ponta no site com Playwright e venda `__QA__` 999990
   (`e2e/devolucao-fora-do-app.spec.ts` cria e usa a venda por `scripts/qa-fora-do-app.mjs`).
   Os 4 estornos que estavam pendentes no Financeiro (R$ 315,00: MICHEL GARCIA 45, Marcos Vinicius
   Ferreira da Conceição 51, FG ASSISTENCIA 142 e 77) foram marcados como pagos com
   `scripts/consertar-estornos-fora-do-app.mjs` (backup + DESFAZER em `docs/registros-banco/2026-11/`).
   **Falta colar no SQL Editor** duas migrações: `2026-11-25-estorno-credito-sem-conta.sql` (o
   "Cancelar crédito" ganha a resposta "só cancelar (não devo nada)": cancela o vale sem abrir conta
   a pagar) e `2026-11-25-pago-tem-valor-pago.sql` (trigger: linha paga sempre tem `valor_pago` —
   hoje o reembolso de devolução grava 0 e a tela soma R$ 0,00).

6. **Cancelar vale sem devolver dinheiro** — em Créditos de Clientes o "Cancelar" agora pergunta as
   três coisas: "ainda vou devolver" (abre conta a pagar), "já devolvi em dinheiro/PIX" (quita e
   registra gaveta/conta) e "só cancelar (não devo nada)" — este último cancela o crédito sem
   criar conta nenhuma (crédito errado, cliente desistiu do vale, ou reembolso já pago fora do app).
   Antes esse caso era impossível: a trava de 22/11 recusava e o vale ficava preso no saldo.
   Testado no site (Playwright `e2e/vale-cancelar-sem-dinheiro.spec.ts` + `scripts/qa-vale-cancelar.mjs`):
   crédito de R$ 25 cancelado, saldo zerado, **zero lançamentos** criados. As duas migrations
   (estorno sem conta e trigger do valor_pago) foram aplicadas em 25/11 e conferidas no banco.

7. **Porteiro do dinheiro (25/11) — as 3 camadas no ar.** Categoria do lançamento agora é lista
   fechada no formulário e na edição inline (agrupada por setor); o **servidor** recusa categoria
   inventada, forma fora do cadastro, "Outros" e pagamento pago sem conta/gaveta
   (`lib/validacao-lancamento.ts`, 10 testes + `e2e/financeiro-porteiro.spec.ts`); e o **banco**
   recusa categoria desconhecida (`categorias_financeiro` + trigger, colada em 25/11 e conferida:
   inventada barrada, grafia antiga aceita, 45 categorias). Criar/editar/apagar lançamento manual
   exige a permissão `financeiro_lancar` (dada aos 11 perfis/cargos que já tinham Financeiro, com
   backup e DESFAZER; revogar em Usuários/Cargos). O Saúde ganhou duas regras novas (forma fora do
   cadastro, pago sem origem nas últimas 48h) e 40 pagamentos PIX sem conta ganharam conta
   (`scripts/consertar-pagamento-sem-conta.mjs`, R$ 50.257,86 → conta única PagBank, conforme
   `docs/mapa/contas-e-pix.md`).
5. **Bot do WhatsApp (25/11)**: foi **recomeçado do zero no modo mínimo** —
   `bot-whatsapp/pix.mjs` responde **só** "qual o PIX" (chave lida de
   `contas.chave_pix` da conta bancária da loja; hoje PagBank Petrópolis,
   `67.262.680/0001-92 · STOR ONE LTDA`) e fica em silêncio em qualquer outro
   assunto. Sem IA, sem produto, sem banco local. O bot completo (`run.mjs`) fica
   no repositório, desligado. **Sessão pareada em 25/11 à noite** (o bot estava com
   a credencial morta desde a tarde — causa abaixo; o pareamento foi refeito e o
   reinício do PM2 já reconecta sem QR). Situação a qualquer momento:
   `node bot-whatsapp/status.mjs`; log de prova de vida: cada mensagem recebida sai
   como `recebi de <número> — PIX: sim/não` (sem o conteúdo).

   **Achado 25/11 — bot mudo depois de um tempo (root cause):** o arranque do
   Windows (`TecnoCell-Bot.bat` na pasta Startup) rodava `pm2 resurrect`, e o dump
   do PM2 restaurava o bot ANTIGO (`run.mjs`) **na mesma pasta de sessão**
   (`auth_petropolis`). Dois bots na mesma sessão = `Bad MAC` em massa
   (`tecnocell-bot-error.log`), depois `sessão inválida (500)`, o `pix.mjs` apagava
   a credencial e o bot caía no QR — "com um tempo ele para de responder". Correções
   (25/11): (a) o `.bat` agora roda `pm2 start ecosystem.config.cjs` + `pm2 save`
   (fonte única — nunca mais volta o `run.mjs`); (b) `pm2 delete`/start pelo
   ecosystem + `pm2 save`, então o dump não tem mais `run.mjs`; (c) `pix.mjs` não
   apaga mais a credencial no erro 500 (transitório) — só 401/405/409/412/440 pedem
   QR novo.

6. **Monitoramento de erro em uso — CONCLUÍDO E NO AR (25/11).** Sobram só itens de
   segurança, nenhum é código:
   - **No ar:** commits `83f06ef` (avisos de tela), `c826c34` (token na tabela `segredos`),
     `3b2254d` (aviso só no horário da loja), `ce3f2a0` (guarda do vigia).
   - **Banco:** `erros_app` (14 colunas, RLS, **0 policies**, 4 índices) e `segredos`
     (RLS, 0 policies) aplicadas pela API de administração do Supabase.
   - **Destino:** bot **@Tecnocellerros_bot** (dedicado, sem webhook). Chat `901717187`
     salvo em `configuracoes` → `erros_chat`; token em `segredos` → `telegram_token_erros`
     (variável de ambiente `TELEGRAM_TOKEN_ERROS` tem precedência quando existir).
   - **Provado ponta a ponta em produção:** erro de teste às 19:31 → cron das 19:40
     entregou (`avisado: true`, `ultimo_envio` gravado). Guarda testada: marcador 2h velho →
     avisou; segunda chamada no dia → "já avisou hoje".
   - **Aviso só no horário:** 08:00 até fechamento configurado + 90 min; domingo em
     silêncio; fora do horário grava e anuncia na abertura. Regra em `lib/vigia-erros.ts`
     (`dentroDoHorarioDeAviso`, `ABRE_MIN`, `FOLGA_FECHAMENTO_MIN`).
   - **Guarda:** cron `7,37 * * * *` → `/api/vigia/erros?job=guarda` avisa se o vigia
     ficar 40 min sem passar (1× por dia).
   - **Resta (segurança, sem pressa):** cadastrar `TELEGRAM_TOKEN_ERROS` na Vercel e apagar
     a linha de `segredos`; revogar o token `sbp_...`; `/revoke` do bot e atualizar o token.
     Detalhe: `docs/mapa/monitoramento-erros.md`.

### Não é para reabrir (decidido com o dono em 23/11)

Sobra de R$ 10,20 do caixa · 4 vale-crédito/estorno já fechados · Banco Original, DPVAT,
acordo 135/2026, nota fiscal de troca (não existem no banco) · 598 lançamentos de venda sem
forma (a forma está em `pagamentos_venda`) · R$ 530 de estorno do RODRIGO PEREIRA · ISEC
−R$ 230 (é de 31/10, está em `docs/registros/2026-10/achados-pos-fechamento.md`) ·
R$ 1.699,89 de compras em dinheiro fora do app (decisão: a partir de dezembro, lançar no dia).

### O que está esperando decisão (não está em andamento)

`docs/futuras-opcoes.md` — regra do “teste”, saída para teste no estoque, quebra de caixa
separada de perda, conferente de perda, lista de devoluções no DRE, backfill de vínculo,
cartão “quanto sobrou pra mim”.

## Nesta rodada (23/11/2026) — particular ligado e data de vencimento certa

**1. As contas pessoais que já estavam lançadas foram para a aba Particular.**
Três linhas que estavam em `Retirada do sócio` eram **conta paga**, não saque:
1.499,78 (pagamento de conta a Luiza Lopes Neves, 02/11), 500,00 (retirada a Leoni De
Souza Azevedo, 02/11) e 96,69 (Supercabo TV, internet da casa, 11/11) — **R$ 2.096,47**.
Viraram `Particular` (subcategoria Pessoal · Pessoal · Casa) por
`scripts/passar-particular.mjs --gravar`, com backup e DESFAZER em
`docs/registros-banco/2026-11/`.

**10. Desfazer recebimento do PDV + status Avaria (os dois pedidos do dono).**
Antes, quitação feita no F9 do PDV **não podia ser desfeita**: o botão do Financeiro vinha
desabilitado e mandava para a tela de Fiados, que não tem desfazer — correção de erro de
balcão só por SQL. Agora o desfazer vale para as duas origens, com três travas: **mesmo
dia** (data da baixa = hoje), **caixa aberto** e **movimento ligado ao lançamento** (a
prova de que o dinheiro entrou). A RPC `desfazer_pagamento_atomico` passou a apagar também
`origem 'pdv'`/`'correcao'` — migration `2026-11-24-desfazer-pagamento-aceita-pdv.sql`
**aplicada em 23/11** (conferido no `pg_proc`), e a action tem rede de segurança que limpa
o movimento se a RPC do banco estiver velha.
Na devolução entrou o status **`Avaria · não vende`**: peça quebrada sai do estoque e não
volta a ser vendida (o RPC já trata status diferente de `ok` assim). Hoje a peça avariada
**não gera despesa** — só baixa de estoque; virar "Perda de troca" no mês é decisão do dono.
**Teste na tela com a Maria Julia de Souza Ferreira Carvalho** (fiados #11213 R$ 7,90 e
#14425 R$ 5,00): F9 quitou as duas com hora real e **dois** movimentos (um por dívida, com
`lancamento_id` e `origem pdv`); o Desfazer ficou habilitado e devolveu o fiado a pendente
com 0 movimentos. Tudo revertido. Script: `scripts/teste-tela-f9-desfazer.mjs`.
Correção de leitura: os "598 lançamentos sem forma" **não são quitação** — são lançamentos
de venda criados pela `finalizar_venda`, cuja forma está em `pagamentos_venda`. Nada de valor, data, forma ou conta foi tocado: é
rótulo, e a despesa do mês continua a mesma. `Retirada do sócio` de novembro ficou
**R$ 0,00** — a aba agora mostra: pró-labore 5.976,00 (pago 20/11) − contas
particulares 2.096,47 = **sobra R$ 3.879,53**.

**2. A aba mostrava o vencimento um dia antes.** `data_vencimento` é `timestamptz` e
data pura entra como meia-noite UTC — 21h do dia anterior em São Paulo. O
`formatDate` tratava como instante: conta do dia 02/11 aparecia como 01/11 (o mesmo
defeito existia no painel e em Relatórios). Agora `formatDate` reconhece meia-noite
UTC como DIA; instante de verdade continua convertido. 5 testes novos em
`test/logica.test.ts`. Armadilha registrada no `AGENTS.md` §9. No ar em `868b4cb`,
conferido na tela: 02/11 · 02/11 · 11/11 · 20/11.

**3. Os quatro itens que o dono não reconhecia saíram da lista.** Nenhum é dinheiro de
novembro: "Banco Original R$ 10.000" e "DPVAT/licenciamento HPG-8E31 R$ 299,24" e
"acordo 135/2026 R$ 200/mês" **não existem** em `lancamentos` nem em `movimentos_caixa`
(varredura por descrição e motivo); "nota fiscal de troca" é documento do fornecedor,
sem valor a lançar. Foco daqui até o fechamento: **mês 11**.

**4. Funcionário não vê o dinheiro do dono no Financeiro.** As linhas `Pró-labore`,
`Retirada do sócio` e `Particular` (e qualquer linha que cite o nome do master) saíram
da lista, dos totais, dos cartões, das opções de filtro e do CSV para quem não é master.
A régua é uma só (`lib/visibilidade-dono.ts`, `semODoDono`) e os nomes do dono vêm do
cadastro de perfis (`is_master`), não de nome fixo no código. Para o master nada mudou.
Armadilha que isso evitou: `not.in` em SQL é nulo quando a coluna é nula, então o filtro
"ingênuo" apagava toda linha sem categoria e toda linha sem pessoa — conferido no banco
(7.522 contra 7.523) e travado por 4 testes.

**5. Peça quebrada não pode voltar para o estoque vendável.** A devolução de 12/11 marcou
a TAG RASTREADORA A'GOLD TCD-06F quebrada como `ok` (status de "peça boa, volta a
vender") e o RPC devolveu a peça ao estoque da loja — 3 unidades, uma delas quebrada.
Baixa corrigida como **perda** e item marcado `avaria`.
**Furo que continua no app:** a tela de devolução só oferece `OK · Venda` e
`Troca · Saída`; não existe botão "peça quebrada/avaria". Quem recebe uma peça quebrada
não tem o que marcar, e o padrão (`ok`) manda a peça de volta para vender. Decisão do
dono pendente: criar o botão `Avaria` (e dizer se a perda vira despesa no mês).

**6. O "🎟️ Vale" da tela de Fiados mostrava o DOBRO.** No dia 23/11 a cobrança saiu com
`Vale R$ 36,00` para o cliente AD CELL BINGEN, cujo extrato dá **R$ 18,00**. Causa: a
leitura de `creditos_clientes` era paginada por offset **sem `ORDER BY`** — o PostgREST
pode devolver a mesma linha em duas páginas, e a soma por cliente contava o movimento
duas vezes. Não era só dele: FORCELL CENTRO aparecia com 112 (certo: 56), BRUNA ALVES
220,76 (certo: 72), HIPERCELL 173 (certo: 79). Corrigido em duas camadas: `.order('id')`
na consulta de créditos e **`fetchAll` descarta `id` repetido** (rede de segurança para
as 214 chamadas paginadas do app). Conferência que prova: `scripts/conferir-vale-tela-vs-banco.mjs`
— antes 2 dobrados e 15 divergentes, agora os 10 clientes com vale batem centavo a
centavo. Também ganharam `.order('id')` as somas de dinheiro de `lib/saldos-contas.ts` e
o cartão "A Receber/A Pagar" do Financeiro. 3 testes novos em `test/robustez.test.ts`.
Armadilha registrada no `AGENTS.md` §9.

**7. Os estornos de 22–23/11 foram gravados FORA da tela e deixaram o saldo errado por
loja.** Três estornos (`RODRIGO PEREIRA` 1.000,00 · `LUIZ CARLOS SANTANA` 67,00 ·
`DENILSON PEÇAS` 45,00) entraram com `loja_id` nulo e sem `estorna_credito_id` — o
caminho da tela (RPC `estornar_credito_cliente`) copia a loja do crédito, liga o vínculo
e recusa estorno que deixaria saldo negativo; por SQL as três travas foram puladas. Como
o saldo é lido **por loja** (é o teto do PDV), o crédito continuava inteiro na loja e o
estorno caía num balde "(sem loja)": **o PDV mostrava 1.025,50 de vale para o RODRIGO
quando o real é 25,50**, 67,00 para o LUIZ e 45,00 para o DENILSON — crédito que não
existia, disponível para gastar. Consertado por `scripts/consertar-estornos-sem-loja.mjs`
(o estorno de 1.000 que cobria dois créditos virou 750 + 250 ligados, com backup e
DESFAZER). Agora os três mostram 25,50 · 0 · 0, e os alarmes 4 e 6 do
`conferir-estornos-credito.mjs` pegam a recaída. `buscarSaldoCredito` passou a resolver a
loja do estorno **pelo crédito que ele cancela**, então nem um estorno feito na mão
consegue inflar o vale do PDV.

**8. Conferência do mês passou a ser SÓ do mês.** A conferência de estornos lia
lançamento desde `2026-09-01` fixo e mostrava saldo de vale acumulado de toda a vida do
cliente — então a lista de novembro vinha com conta de setembro/outubro no meio (o caso do
ISEC é de **31/10**). Corrigido: toda consulta recorta pelo mês (`data_vencimento`/
`created_at` dentro do mês), e o alarme de "saldo negativo" virou "estorno **deste mês**
que passou do saldo". O que atravessa mês é **saldo**, não conta: dívida de cliente em
aberto (fiado) e saldo de vale-crédito, lidos como saldo do dia. Achado de mês fechado vai
para `docs/registros/2026-10/achados-pos-fechamento.md` — não para a lista de novembro.
Regra escrita no `AGENTS.md` §9.

**9. "Recebimento no domingo" era hora de pagamento gravada como data.** O dono avisou
que domingo a loja não abre, e a conferência tinha apontado pagamento no domingo 22/11.
Conferido: **zero venda, zero caixa, zero movimento de gaveta, zero devolução** no
domingo — a loja não abriu mesmo. O que aparecia era a RPC `receber_fiado_reais` gravando
`data_pagamento = (now() at time zone 'America/Sao_Paulo')::date` — **data pura** numa
coluna `timestamptz`, que vira meia-noite UTC = **21h do dia anterior** em São Paulo.
Assim, pagamento de segunda 23/11 aparecia como domingo 22/11 às 21h. Em novembro isso
afeta **3.240 dos 3.998** lançamentos pagos. A hora real de cada baixa está em
`historico_pagamentos`.
Correções prontas: migration `2026-11-24-fiado-data-pagamento-real.sql` (troca o `::date`
por `now()`; resto do corpo idêntico) e `scripts/consertar-hora-pagamento.mjs` (devolve a
hora das 2.550 linhas que têm a hora no histórico; 690 não têm hora em lugar nenhum, mas o
dia está certo). O script de conferência passou a tratar data pura como DIA, então esse
falso alarme não volta.
**Aplicado em 23/11 (o dono colou no SQL Editor, "Success. No rows returned"):**
`2026-11-24-fiado-data-pagamento-real.sql` e
`2026-11-24-recebimento-lote-instante-e-vinculo.sql` — conferido no `pg_proc`: as duas
funções estão com `now()` e a de lote já cria um movimento por dívida com `lancamento_id`
+ `origem`. O backfill das 2.552 horas foi gravado (backup e DESFAZER em
`docs/registros-banco/2026-11/`).

## Nesta rodada (22/11/2026) — dinheiro que estava fora do Financeiro + aba Particular

**O problema que a rodada resolveu:** novembro tinha muito dinheiro que saiu e não
estava no app — reembolso pago por PIX, despesa fixa, retirada de caixa. O resultado
do mês aparecia R$ 33 mil melhor do que foi.

**1. Extrato do PagBank (01–21/11) cruzado com o app.** 130 saídas (R$ 60.387,51):
70 casavam com lançamento, **60 não tinham nada**. Foram lançadas 51 (aluguel
Petrópolis, energia Enel, advogado outubro, contabilidade e honorários de novembro
pendentes, impostos/Receita Federal, FGTS da Caixa lidos por OCR, combustível,
alimentação, confraternização, passagens São Paulo, pró-labore, contas do sócio,
supercabo, Mercado Livre, recarga de cartão, adiantamentos do João Vítor, comissão,
13º 1ª parcela, motoboy, tarifas PagBank). Detalhe e prova de cada uma em
`docs/registros/2026-11/lancamento-novembro.md`.

**2. Lista de estornos do WhatsApp (`Downloads\INDRiQUE Proncipal.zip`).** 39 pedidos,
R$ 5.526,90. Cruzamento com `devolucoes` mostrou o furo: **a devolução era registrada
como "sem reembolso" e o dinheiro pago por PIX fora do app não virava lançamento** —
o RPC só cria `Devolução — nome` quando o reembolso é maior que zero. Resultado:
**51 lançamentos de devolução (R$ 6.509,30)** criados nesta rodada; antes eram 7.

**3. Trava de reembolso (banco + tela).** Migration
`supabase/migrations/2026-11-22-devolucao-exige-forma-de-reembolso.sql` (aplicada no
SQL Editor pelo dono): `registrar_devolucao` recusa reembolso > 0 com
`sem_reembolso`/`cancelamento_fiado` e misto sem nenhuma forma real. Na tela
(`DevolucoesClient.tsx`): "Sem reembolso" deixa de existir quando há valor a devolver,
aviso vermelho de saída não lançada, aviso âmbar em venda fiada e prévia do
vale-crédito que nasce.

**4. Retiradas de caixa de 03–05/11 (R$ 1.005,70).** Investigadas uma a uma no app:
10 ligadas ao destino (2 devoluções pagas em dinheiro, taxa, motoboy, 3 quebras de
caixa) e 4 são correção de pagamento (decisão do dono). Caixa conferido depois:
Petrópolis diferença 0,00 · Teresópolis sobra de 5,00 (a de 03/11).

**5. Classificação arrumada.** `Pró-labore` separado de `Retirada do sócio` ·
`Perda de troca` separada de `Perda` · `Bônus` e `Vale transporte` dentro de
`Salários` · categorias novas no catálogo (**Jurídico**, **Tarifas bancárias**,
**Particular**, **Perda de troca**) · **14 linhas sem categoria → 0** · **14 linhas
de fornecedor sem cadastro ligado → 0** (R$ 16.780,70, incluindo os 141,00 de 11/11
que eram do ZL).

**6. Aba nova: `/painel/particular` (master).** Pró-labore do mês, contas
particulares pagas, pendentes e **sobra para retirar**, com navegação de mês e atalho
`+ Nova conta particular` (pré-preenche A Pagar + categoria Particular). Pró-labore
fixo **4.000 Petrópolis + 2.000 Teresópolis**, dia 30 — lançado de dez/2026 a jun/2027.

**7. Bug real achado no check-up:** o botão **"Sair"** estourava
`Cannot read properties of null (reading 'submit')` (o `form.submit()` rodava depois
do `await signOut()`, com `currentTarget` nulo). Corrigido em `94faa83`.

**Check-up:** `docs/registros/2026-11/checkup-22-11.md` e
`docs/registros/2026-11/checkup-particular-22-11.md`. 87 telas em produção (86 OK,
1 falso positivo da impressão) · `tsc` 0 · CRUD da aba com `__QA__` e zero restos.
Commits: `af9ab04` · `1716536` · `7358fa5` · `94faa83` · `7ec235c`.

**Bloco de testes e melhoria sem o dono (22/11, fim da rodada):**

- **Testes de lógica: 249 passando, 0 falhando** em 10 arquivos (eram 238 em 8).
  Novos: `test/particular.test.ts` (10 casos da conta da aba: sobra, cancelado fora
  da conta, pendente não abate, sobra negativa, centavos) e
  `test/financeiro-setores.test.ts` (11 casos: categorias novas no setor certo,
  grafias legadas de mercadoria, sugestão do formulário sem as legadas).
  Obs.: `test/logica.test.ts` sai com código 1 apesar de 86/86 passarem — condição
  anterior a esta rodada, não é regressão; os arquivos novos saem com 0.
- **`npm run build` = sucesso** (Next 16.2.11, 112 páginas geradas).
- **`lib/particular.ts` criado**: o cálculo da aba saiu da página e virou função pura
  testável; a página consome `resumoParticular()`.
- **`scripts/conferir-estornos-credito.mjs` criado** (só leitura): acha estorno com
  conta a pagar aberta e reembolso já pago, crédito estornado que continua no saldo e
  "Estorno de crédito" pendente. Rodado em novembro: **nada a apontar**.
- **Financeiro → filtro**: `Fornecedor / Mercadoria` e `fornecedor/mercadoria` deixaram
  de cair em "❓ Sem categoria" (entraram no setor Fornecedores só para o filtro; a
  sugestão do formulário continua oferecendo apenas `Mercadoria`).
- **Armadilha nova no `AGENTS.md` §9:** estorno de crédito × reembolso já pago (caso
  RODRIGO PEREIRA, R$ 530 fantasma + R$ 1.000 de crédito preso).
- Foto final do mês em `docs/fechamento/2026-11/app.json`: despesas Petrópolis
  R$ 145.100,47 · Teresópolis R$ 116.331,61.

**O que ficou aberto — SÓ ISTO:**

> Consolidado no bloco **ESTADO ATUAL** no topo deste arquivo (fim do dia 23/11). A lista
> viva é aquela: fechar novembro · comparar a dívida do fornecedor com o extrato ·
> lançar as contas particulares do mês.

**Histórico do que esta rodada fechou** (não volta para a lista; cada linha teve prova):

- **Maria Julia de Souza Ferreira Carvalho — R$ 65,00 da TAG quebrada** (devolução de 12/11
  da venda #12938): ela quebrou a peça, não recebe reembolso; a peça saiu do estoque
  vendável como perda (`baixar-tag-quebrada.mjs`, estoque 3 → 2, item marcado `avaria`) e a
  despesa “Perda: TAG RASTREADORA…” (R$ 50,00) nasceu automática no banco. Os R$ 65,00
  estão pagos em PIX desde 11/11. **Fechado.**
- **R$ 1.699,89 de compras pagas em dinheiro fora do app** (Petrópolis 1.049,39 +
  Teresópolis 650,50): o caderno do dono é a verdade. Detalhe em
  `docs/registros/2026-11/divergencias-dinheiro-vivo-23-11.md`. Decisão do dono: a partir
  de dezembro, todo gasto em dinheiro entra no app no dia. **Fechado como decisão.**
- **DRE de novembro**: mudou de régua (ver ESTADO ATUAL). Números conferidos fora da tela
  por `scripts/dre-por-loja.mjs` e pela conta do dono
  (`scripts/conferir-conta-do-dono.mjs`: entrada × saída fecha em 0,02%). **Fechado.**

**Menu do que NÃO está em andamento (decisão futura do dono):** `docs/futuras-opcoes.md`
— regra do “teste” (755 cancelamentos de fiado em novembro, 70% com motivo “teste”, R$
42.750,87), saída para teste no estoque, quebra de caixa separada de perda, conferente de
perda, lista de devoluções dentro do DRE, backfill de vínculo dos recebimentos antigos e
cartão “quanto sobrou pra mim”. Nada disso entra na lista de pendências.

**Fechados em 23/11 — não voltam:** R$ 530,00 de estorno do RODRIGO PEREIRA (cancelado
e crédito estornado) · LK CELL 61,00 (pago em 13/11) · Banco Original R$ 10.000 ·
DPVAT/licenciamento HPG-8E31 R$ 299,24 · acordo 135/2026 · nota fiscal de troca (não
existem em `lancamentos` nem em `movimentos_caixa`; conferido por descrição e motivo).

**RESOLVIDO — não volta para a lista (cada um com prova):**

| Assunto | Prova |
|---|---|
| **14 devoluções / contagem de estoque** | era leitura errada da coluna `devolucao_id`; o dono já tratou. Dinheiro lançado, assunto encerrado |
| **RODRIGO PEREIRA 1.530,90** | está na lista de estornos do WhatsApp; lançado e pago em 19/11 (`Devolução — RODRIGO PEREIRA`) |
| **8 PIX "sem nome"** | todos lançados com o nome de fantasia do cadastro (STAR Manutenção, SUPERCELL, Diego Santos, Control Z…) |
| **3 casos de vale-crédito** (VT CELL 100 · Arthur Dias 55 · Larissa 141) | o crédito foi criado **e consumido** — o cliente recebeu em crédito, não há dinheiro a devolver |
| **Comissão 0,5% de outubro** | não é valor fixo: é precificada nas vendas no fim do mês |
| **R$ 1,00 do Fernando** (pediu 91, saiu 90) | insignificante por decisão do dono |
| **141,00 de 11/11** | atribuído ao ZL (comprovante: FERNANDES DA SILVA) |
| **14 linhas sem categoria / 14 de fornecedor sem cadastro** | classificadas e ligadas ao cadastro (R$ 16.780,70) |
| **Duas devoluções de 250 na venda #12657** | é 1 peça devolvida (`ok`) + 1 em troca (`troca`) do mesmo item — sem duplicidade |
| **Contas pessoais fora da aba Particular** | migradas em 23/11: as 3 linhas de `Retirada do sócio` que eram conta paga viraram `Particular` (R$ 2.096,47) |
| **Sobra de R$ 10,20 do caixa de novembro** | o dono decidiu em 23/11 que já estava tratada — não é pendência e não volta para a lista |


## Nesta rodada (18/11/2026) — importador de nota por foto, encomenda e caixa

**Deduplicação do bot do PIX estava cega** (`app/api/telegram/comprovante/route.ts`).
O `deduplica()` lia `comprovantes_pix` inteira, sem range: o PostgREST corta em 1000
linhas e devolve as mais antigas, então desde meados de outubro (quando a tabela passou
de 1000 linhas) o bot só enxergava setembro — duplicados deixaram de ser marcados e o
grupo parou de receber o aviso "COMPROVANTE JÁ ENVIADO". Correção: TODA leitura de
`comprovantes_pix` no bot passou a ser paginada (`paginar`/`comprovantesRecentes`) —
dedup, planilha, fechar, /revisar, reenvio e histórico. O dedup olha só os últimos 2
dias (cópia antiga não é retrabalhada: já foi paga e enviada) e o aviso no grupo sai só
quando a cópia chega nas últimas 24h. As 19 marcações de duplicado antigas que um
deploy intermediário tinha feito foram revertidas — nada antigo foi tocado. Armadilha
registrada no `AGENTS.md`.

**Despesa "quitada" em dinheiro agora cria a retirada ligada no caixa** (mesma régua do
botão "Pago" com "Saiu da gaveta"). Antes esta ligação só existia no "Pago": quem lançava
a despesa com o checkbox "quitado" fazia o dinheiro sair da gaveta sem movimento e o
fechamento travava com "Saíram R$ X do caixa sem destino" — foi o caso da Teresópolis em
17/11 (motoboy R$ 70,00) e da Petrópolis em 18/11 (motoboy R$ 20,00). O movimento sai com
`origem 'financeiro'` e `lancamento_id`, então o "Desfazer" também o enxerga. Só vale
para forma Dinheiro; PIX/cartão não passam pela gaveta. Quando o lançamento TEM conta
(cofre/banco), a gaveta não é tocada — a saída fica só na conta.

**Checklist da semana** (o que a rodada noturna fechou, 5 testes de erro, 50 ligações
de tela, 86 telas, telas pesadas medidas e limpeza): `docs/registros/2026-11/semana-checklist.md`.

**Importar Nota por Foto** (`Compras → Importar por foto`, rota `/painel/compras/importar`):
a pessoa anexa as fotos da nota que chegou (pode várias páginas), o app lê os itens com a
mesma visão do bot do PIX (Gemini, DeepSeek de reserva) e casa cada item com o catálogo
(nome normalizado, token a token, mínimo 60%). A nota nasce **pendente** — receber (mover
estoque) continua sendo o botão de gente no detalhe da nota. Pedido do dono em 18/11.
Testado com as notas reais da H2O (fotos em `Downloads`): 56 itens lidos, 56 casados;
criação validada de ponta a ponta com Playwright (nota de teste criada e apagada no mesmo
dia). Leitura em `lib/nota-leitura.ts`, testes em `test/nota-leitura.test.ts`. O botão
"Importar por foto" também aparece na tela "Notas de Entrada" e na "Nova Nota de Entrada".

## Nesta rodada (18/11/2026) — encomenda não mexe mais no estoque

**Botão "✓ Chegou" da encomenda não cadastra produto e não dá entrada no estoque**
(`3952d64`). Ele fazia três coisas além de avisar a chegada: criava o produto com o
**texto livre digitado no balcão** (nome torto, duplicado), sobrescrevia o
`preco_custo` do produto que já existia (matando o custo médio ponderado) e somava
quantidade direto na tabela `estoque`, sem passar pelo RPC `movimentar_estoque` —
sem movimentação e **contando a mesma peça duas vezes** quando a nota de entrada
chegava. Agora `aprovarEncomenda` grava só `status`, `custo` e `aprovado_em`.

- A **entrada continua sendo a nota de entrada** (RPC `receber_nota_entrada`: grava
  movimentação, distribui série e recalcula o custo pela média ponderada).
- A atendente **continua podendo encomendar item sem cadastro** — a opção não foi
  tocada (`NovaEncomenda.tsx` e `criarEncomenda` iguais). O que mudou é que a peça
  nova agora precisa de cadastro em **Produtos** antes da nota, porque a nota só
  aceita produto que já existe (`AddItemNota.tsx` busca, não cria).

**Limpeza dos cadastros que aquele caminho já tinha criado** (`69ebd25`, com
`scripts/limpar-produtos-encomenda.mjs` e `scripts/fundir-produto.mjs` — ensaiam por
padrão, fazem backup e recusam quando o cadastro tem item de nota ou número de série):

- **Apagados** (2): nome errado com gêmeo correto no catálogo, estoque 0 e sem venda —
  `frontal sansung m54 original nacional com aro` e
  `11766 - FRONTAL SAMSUNG S23 ULTRA OLED COM ARO`.
- **Fundidos** (4): a venda e o preço de tabela foram para o cadastro que sobrevive —
  TAMPA IPHONE 12 VERMELHA (fica o do SIGE, o clone tinha preço 41 contra custo 45),
  GAVETA SAMSUNG S21 FE CHUMBO (preço 50), GAVETA XIAOMIMI 9T/9T PRO PRETO (preço 40)
  e `frontal poco 81` → **FRONTAL XIAOMI REDMI 15 4G/5G/POCO M7 4G/POCO M7 PLUS 5G/
  NOTE 15R/POCO C81 PREMIUM \*\*ZL\*\* SEM ARO** (a unidade de estoque foi junto).
- **Ficaram (7)**: TAMPA REALME NOTE 60 AZUL · EXTENSOR A71 VERSÃO REVA06 · BOTAO
  EXTERNO VOLUME/POWER SAMSUNG A05 A055 LILÁS · BATERIA SAMSUNG A14 … \*ROX\* · BATERIA
  XIAOMI REDMI NOTE 9 … BM54 \*HK\* · CASE COURO IPHONE 15 · CASE COURO IPHONE 15 PRO
  MAX. Comparados contra os **8.184 produtos** do catálogo, **não são cópia de nada**
  (as *ROX*/\*HK\*/\*PREMIUM\* da mesma bateria e CASE COURO × CAPAS CASE são SKUs
  diferentes), e todos têm venda ou item de nota ligado.
- Backups do estado anterior: `docs/registros-banco/2026-11/backup-produtos-encomenda-*.json`
  e `backup-fundir-produto-*.json`.

**Varredura do catálogo (só leitura):** 15 nomes repetidos em 8.184 produtos e
**nenhum** veio do botão da encomenda. Os grandes grupos são convenção antiga do SIGE
(`COMPONENTE LIVRE` × 403, `CADASTRO INATIVO` × 6, `BATERIA LIVRE` × 3); os pares já
existentes (KIT 6 ESPATULAS AMARELAS, TAMPA XIAOMI MI 9 PRETA, FRONTAL SAMSUNG S10 /
S10 PLUS / S21 PLUS OLED NACIONAL COM ARO, LENTE CAMERA SAMSUNG S9 G960, CHIP VIVO,
GAVETA XIAOMI REDMI 9A AZUL, CAIXA DE SOM KAPBOM KA-8776, MOUSE COM FIO LEHMOX LEY-28,
PENDRIVE/CARTAO DE MEMORIA KAPBOM 128GB) vêm do SIGE. Só um par tem id do app e os
dois estão **inativos**.

**Caixa de Teresópolis da sessão de 16/11 fechado.** O fechamento travava por uma
retirada de **R$ 550,00 lançada em PIX** com motivo "QUITEI ERRADO": a trava recusa
retirada sem lançamento de destino, e o par que foi lançado para "desfazer" (retirada
550 em PIX + reforço 550 em **dinheiro**) **não se anula** — o reforço em dinheiro
somava 550 na gaveta e o esperado ia a R$ 2.016,30 contra R$ 1.466,30 reais.

- A retirada foi removida (era correção de digitação, sem dinheiro saindo) e o caixa
  fechou com contado = esperado = **R$ 2.016,30**, divergência **0**.
- Composição: troco 200,00 + vendas em dinheiro 289,30 + fiado recebido em dinheiro
  1.166,00 + reforço em dinheiro 550,00 − devolução em dinheiro 189,00.
- Rastro: `caixas.pix_resolucao` + `logs_atividade` (`caixa.fechar`) + backup
  `docs/registros-banco/backup-caixa-tere-2026-11-17.json`. Ferramenta:
  `scripts/fechar-caixa-tere-2026-11-16.mjs` (roda em ensaio com `DRY=1`).
- **PIX do dia não foi abatido de propósito**: o único PIX classificado como
  fornecedor (R$ 66,76) caiu em **CNPJ da própria rede**, então não é dívida a abater.
  Ficou registrado como não abatido.

**PIX do dia: dinheiro na chave da loja irmã deixou de virar dívida de fornecedor**
(`022e2cf`). A lista de "nossa conta" usava só o CNPJ da **loja do caixa**; PIX que
caía no CNPJ da outra loja casava com o cadastro de fornecedor dela e o fechamento
abatia dívida. Agora entra o CNPJ de **toda** a rede (lojas + chaves das contas).
Verificado com o caixa de 16/11: os R$ 66,76 passaram a sair como conta própria.

**Revisão independente do corte (Antigravity, 18/11) — "SIM COM RESSALVAS".** Não
sobrou nenhum outro caminho que cadastre produto ou dê entrada no estoque a partir de
`encomendas`: a tabela só recebe `update` de status/custo, criação de produto ficou
restrita a `salvarProduto` e entrada de estoque só pela nota. Sobre o `022e2cf`, o
risco de um PIX real de fornecedor virar conta própria é quase nulo (só o CNPJ das
lojas entrou na lista) e, se acontecesse, o efeito seria dívida ficar em aberto para
baixa manual — **sem perda de dinheiro**. Achados que ele levantou:

- **`EncomendasEspeciais.tsx` exige custo maior que zero** para marcar "Chegou"
  (`!(custo > 0)`). Como o custo virou só registro, isso trava encomenda de peça
  trocada em garantia (custo zero). Corrigir: campo passa a ser opcional.
- **`lib/pix-do-dia.ts` só leva `cnpj` das lojas para `docsProprios`**; se o
  comprovante da loja irmã trouxer só nome/razão social, ela não é reconhecida como
  conta própria. Corrigir: incluir `lojas.nome` em `nomesProprios`.
- **Consequência operacional do corte:** peça que chegou e foi lançada pela nota só
  baixa do estoque se for vendida pelo **cadastro do produto**. Venda como "item
  avulso" (sem `produto_id`) não baixa — sobra estoque. Vale avisar o balcão.

**Checklist de fechamento da rodada:** `docs/registros/2026-11/checkup-18-11.md` —
`tsc` 0 · **229 testes** de lógica · **85 telas** em produção sem erro (só o falso
positivo da página de impressão) · deploy confirmado com o código do dia · zero
referência órfã nova no banco. **Suíte e2e não rodada por decisão do dono** (escreve
no banco de produção; volta depois que as duas lojas fecharem o caixa). **Invariantes
do mês não rodaram**: falta `SUPABASE_ACCESS_TOKEN` no ambiente.

**Importador de nota por foto: parou de escolher a peça errada, e ganhou classe**
(18/11). Dois defeitos no mesmo lugar:

- **Número de modelo virou obrigatório.** A nota dizia "13 INCELL JK" e o app
  escolhia a "11 JK": duas de três palavras batiam e o número não era exigido. Pior,
  a comparação era `includes`, então "11" casava dentro de "A115". Agora compara
  **palavra por palavra** e todo número da nota tem que existir no nome do produto.
  Quando não há a peça certa, a linha fica **sem produto** (a pessoa escolhe na tela)
  — peça errada é prejuízo silencioso, linha em branco a pessoa resolve em 2 cliques.
- **Classe da nota** (`lib/nota-classes.ts`, novo — arquivo sem nada de servidor
  porque a tela usa a mesma régua): campo "De que trata esta nota?" no importador
  (telas/frontais · baterias · películas · tampas/gavetas · placas/conectores ·
  flex/botões · lentes/câmeras · alto-falantes · acessórios) **e** leitura automática
  do que a pessoa escreve no topo da lista ("TELAS E FRONTAIS"). A classe filtra as
  famílias do catálogo (a 1ª palavra do nome: FRONTAL 1.150, TAMPA 980, FLEX 564,
  BATERIA 535, PLACA 357, PELICULA 331…) — o casamento compara contra centenas em vez
  de 8.177 — e encolhe o `<select>` de produto, que listava o catálogo inteiro.
- Testes: `test/nota-leitura.test.ts` foi de 4 para **8 casos** (número obrigatório,
  "11" não casa em "A115", classe separando bateria de frontal, leitura da classe no
  texto livre). Total do projeto: **238 testes**.

**Importador de nota: ajuda na tela, busca no lugar da lista de 8 mil** (18/11). A tela
carregava o **catálogo inteiro** (8.177 produtos, ~meio mega de payload) só para montar
um `<select>` por linha — lista em que ninguém acha nada. Agora:

- **Busca por linha** (`EscolherProduto.tsx`): digita "a15" ou "13 jk" e o servidor
  devolve **no máximo 12** já filtrados pela classe (`buscarProdutosNota`, mesma régua
  de `palavrasBusca`/`aplicaBusca` do PDV, número exigindo palavra inteira). A página
  não carrega mais produto nenhum — quem lança a nota é a **estoquista**, e a tela
  abria pesada por causa disso.
- **"❓ Como lançar a nota"** (`AjudaNota.tsx`, `<details>`, funciona sem JS): os 5
  passos, o que significa produto preenchido / "⚠ conferir" / linha amarela em branco,
  a regra "nunca escolha no chute", o caminho para peça sem cadastro (Produtos → Nova
  peça → volta pra nota) e os quatro erros que já aconteceram aqui. Mesmo padrão do
  "Como fechar" do caixa.

**Nota com várias páginas: a trava era o tamanho, não a tela** (18/11). O importador
recusava várias fotos da mesma nota porque a server action tem teto de **4 MB**
(`next.config.ts`) e a Vercel corta em ~4,5 MB — foto de celular tem 2–4 MB cada, então
**3 páginas da nota da ADL (R$ 20.523,00) já estouravam** e o envio morria. Tentativa de
"uma nota por foto" foi descartada pelo dono: 3 páginas viram 3 notas com valor quebrado.

- **As fotos são comprimidas no navegador** (`lib/comprimir-foto.ts`: lado maior 1700 px,
  JPEG 0,72; foto já pequena não é recomprimida). Uma nota de ~10 páginas cabe no envio.
- **A leitura passou a ser FOTO POR FOTO** — era o outro furo: mandando as páginas numa
  chamada só, o motor de visão transcrevia **apenas a primeira imagem** e a nota de 3
  páginas vinha com 1/3 dos itens. Agora lê 3 fotos por vez (em paralelo, para não
  estourar o provedor) e soma as listas na ordem das páginas. Página que não render
  nada vira **aviso amarelo com o número dela**, em vez de sumir em silêncio.
- A tela mostra o total escolhido e o total enviado depois de comprimir.
- Teto do servidor em 3,8 MB, com mensagem dizendo para dividir em duas leituras da
  MESMA nota quando não couber.
- **Todas as fotos continuam virando UMA nota** — os itens das páginas somam.

**Pendências que esta rodada deixou — só uma é código:**

1. **✅ As duas correções da revisão foram aplicadas:** custo da chegada virou **opcional** (peça de garantia/troca entra com
   custo zero) e o **nome da loja** entrou na lista de conta própria do PIX do dia,
   travado por dois casos novos em `test/pix-destinos.test.ts` (nome da loja casa;
   fornecedor que cita a cidade no meio do nome continua fora).
2. **✅ A trava de retirada foi alinhada com a régua da gaveta (A+C, 18/11).** A trava
   recusava qualquer retirada sem destino escrito, olhando só `tipo` — mas
   `calcular_valor_esperado` soma apenas forma **dinheiro**. Resultado: retirada lançada
   em PIX (que não tira cédula nenhuma) travava o fechamento de um caixa correto — foi o
   que aconteceu em Teresópolis. Conserto em três frentes:
   - **origem (A):** `registrarRetirada` só aceita forma dinheiro — o `<select>` da tela
     passou a oferecer só isso e o **servidor recusa** forma errada, com a mensagem
     apontando o caminho certo (Contas → transferência, ou Financeiro → Pago).
   - **trava:** passou a considerar só `forma_pagamento ilike '%dinheiro%'` — dinheiro
     sem destino **continua travando**, que é o que ela existe para proteger.
   - **aviso (C):** retirada não-dinheiro sem destino virou aviso amarelo no fechamento
     (`lib/avisos-caixa.ts`, `retiradasForaDaGavetaSemDestino`), nunca bloqueio — a
     gaveta está certa, mas o dinheiro saiu da conta sem rastro.
   Teste novo em `test/avisos-caixa.test.ts` (avisa e **não** pede ciência). Estado atual
   do dado: 67 retiradas não-dinheiro sem destino no histórico, **todas anteriores a
   06/11** e **nenhuma em caixa aberto** — não há nada travado hoje.

**O que NÃO é pendência (verificado em 18/11, para não voltar como fantasma):**

- **PLANETA CELL 12.324,96** é o valor do app, sem diferença marcada no registro
  oficial (`docs/registros/2026-11/baixa-de-pagamento-em-nota.md` §15). Não existe
  "−231,00 em aberto".
- **R$ 95,00 da ADL** está nomeado e é do lado da **planilha**: algum pagamento saiu
  da planilha de 13/11 para a de 17/11 (`baixa-de-pagamento-em-nota.md` §14). O dado do
  app está certo; quem responde é o dono, com a planilha na mão.
- **Peças de troca sem fornecedor** é **métrica** de qualidade, não tarefa: 42 peças /
  R$ 2.827,69 em 17/11 (`conferencia-trocas-2026-11-17.md`). Varia com o movimento.
- **Os avisos do `conferir-divida-fornecedor.mjs`** ("pagamento virou dívida", "nota
  não fecha") são a **convenção do app** sendo acusada: o script soma `valor` +
  histórico, e o abatimento fica gravado no `valor` com o texto na descrição. A dívida
  por fornecedor já fecha com a planilha (H2O igual, ADL − R$ 375,00 nomeados). Regra do
  `AGENTS.md` §9: conferente não pode acusar o padrão documentado.
- **Suíte e2e** e **invariantes do mês** não são pendência de sistema: a e2e espera o
  caixa fechar (decisão do dono) e os invariantes só precisam do
  `SUPABASE_ACCESS_TOKEN` no ambiente.

## Rodada anterior (17/11/2026) — dívida de fornecedor: causa encontrada

O dono relatou às 08:31 que ADL e H2O não batiam com a planilha. **Causa da ADL
confirmada e explicada ao centavo:** uma linha "PAGAMENTO DE MERCADORIA" de
R$ 4.031,40 (criada 12/11 18:26 sem vínculo de cadastro) foi **desfeita hoje às
11:17** — e "Desfazer pagamento" devolve a linha para pendente, ou seja, o app passa
a cobrar um dinheiro que já saiu. Isso explica os dois lados: pago −4.031,40 e
pendente +4.031,40 (o resto da diferença do pendente é R$ 375,00 que falta nomear).

**Defeito de desenho registrado:** `desfazerPagamento` é assimétrico — o "Pago" de
mercadoria encolhe a nota (`abaterNaDivida`), o "Desfazer" não devolve o valor para a
nota. Está na seção 9 do `AGENTS.md` e detalhado em
`docs/registros/2026-11/baixa-de-pagamento-em-nota.md` §13.

**Pendente de decisão do dono:** (1) voltar a linha da ADL para paga, apagá-la ou
abater na nota; (2) de onde vêm os R$ 375,00 da ADL; (3) quais das 4 notas da H2O a
planilha já considera pagas (#110 2.496,00 · #117 12.483,00 · #118 11.462,90 ·
ESPECIAIS 123,44) — é o que fecha os R$ 11.642,29 da H2O.

**Ferramentas novas (só leem, nada gravam):** `scripts/conferir-divida-fornecedor.mjs`,
`scripts/diagnostico-fornecedor.mjs`, `scripts/investigar-pendentes.mjs`,
`scripts/pix-x-divida-fornecedor.mjs`.

**Corrigido em 17/11 (autorizado pelo dono, com backup e DESFAZER em
`docs/registros-banco/2026-11/`):** a linha de R$ 4.031,40 da ADL voltou para paga (sem
encolher nota) e os dois pagamentos de 16/11 da H2O (R$ 4.445,19 + R$ 7.197,10) foram
abatidos nas notas. Resultado: **H2O R$ 14.885,23 = planilha** e **ADL R$ 23.003,68**
(faltam R$ 375,00 = R$ 280,00 de um PIX de 13/11 ao Mais Barato que a planilha não tem
+ R$ 95,00 que mudaram na planilha).

**Pendente de decisão do dono:** de onde vêm os **R$ 95,00** que saíram da planilha da
ADL entre 13/11 e hoje.

**Corrigido no código (autorizado com "pode" em 17/11):**
`criarLancamento` com "quitado" agora abate a nota do fornecedor (a causa raiz dos
R$ 11.642,29); `desfazerPagamento` devolve o valor para a nota — cada abatimento leva o
carimbo `lancamento_id` e a conta é a função pura `planejarEstornoNota`
(`lib/estorno-abatimento.ts`, 9 casos em `test/estorno.test.ts`), nota zerada volta para
'pendente'; o crédito do `abaterNaDivida` nasce com `pessoa_id`; e o histórico das notas
#114 (ADL 502,00), #118 (H2O 1.337,50) e #112 (ZL 100,00) foi completado sem mexer em
valor (`scripts/completar-historico-abatimentos.mjs`).

**Ferramenta corrigida:** `conferir-divida-fornecedor.mjs` engolia as linhas de crédito
(negativas) e inflava a dívida — INOVA 35.243,70 e ZL 2.786,50 são os números certos.

## Rodada anterior (17/11/2026) — tutorial da troca na tela

**O tutorial agora está na página.** Antes era só documento em `docs/receitas/`;
quem atende não abre documento. Agora a aba Estoque → Trocas tem um painel
fechado **"Como funciona a troca com fornecedor"** com: o caminho da peça nos 4
passos (com o nome exato de cada botão), o que cada situação quer dizer, o que
significa cada número do topo, as 5 regras do dinheiro e o **roteiro de
conferência** para análise futura (ordem de checar antes de acusar erro, tabela
"onde cada número nasce", a armadilha do `excluirTroca`).
(`app/painel/trocas/Tutorial.tsx`, renderizado em `page.tsx`)

É `<details>` de propósito: fechado por padrão (não empurra a lista de 200+
linhas) e funciona sem JavaScript. O valor da tolerância aparece no texto lendo
`configuracoes` — se o dono mudar em Configurações, o texto acompanha sozinho.
Teste: `e2e/trocas-tutorial.spec.ts` (abre e confere o conteúdo).

**Tolerância virou campo de tela:** Configurações → **Troca com fornecedor**
(CampoDinheiro, padrão R$ 200, teto R$ 1.000) grava em `configuracoes` chave
`trocas`. Era o "falta a tela" da rodada anterior.

Fonte única: o documento `docs/receitas/tutorial-trocas-fornecedor.md` foi
reduzido a **como conferir os números** — o texto para pessoas mora na tela.

## Rodada anterior (16/11/2026) — troca com fornecedor

**Regra corrigida:** o retorno da troca entra **sempre no PETRÓPOLIS ESTOQUE** (o
fundo), qualquer que seja a loja de onde a peça saiu; a loja recebe por
transferência quando precisar. Antes o sistema creditava no estoque da loja de
origem — foi o que mandou a peça do 15 Pro Max para Teresópolis estoque.
(`app/painel/trocas/actions.ts`)

**Retorno agora pergunta o que voltou.** O botão virou **"✓ Chegou do
fornecedor"** e oferece "voltou a mesma peça" ou "voltou outra peça" (com busca).
Antes ele lançava **sempre o mesmo produto**: quando o fornecedor mandava modelo
diferente, o crédito ia para o item errado e a perda nunca era calculada.
(`TrocasClient.tsx`, componente `RetornoDaTroca`)

**Tolerância de diferença: R$ 100** (confirmada pelo dono; faixa considerada era
R$ 100–200). Diferença até o limite **não vira perda** — fica registrada como
observação. Acima disso a perda é registrada com o valor exato. O número vive em
`configuracoes` → chave `trocas` → `tolerancia_diferenca` (padrão 100, teto 1000);
**falta a tela** para o dono editar.

**Painel "Onde está o dinheiro"** na aba Trocas: por fornecedor, peças, valor a
custo e dias da peça mais antiga (vermelho acima de 30). Mostra também peças sem
fornecedor definido. (`page.tsx` + `PainelFornecedores`)

**Script de conferência:** `node scripts/conferencia-trocas.mjs` (só lê) — peças
com o fornecedor por loja e por fornecedor, fila de cobrança, **troca que voltou
sem entrada de estoque** e **peça que entrou fora do fundo**.

**Tutorial para o balcão:** `docs/receitas/tutorial-trocas-fornecedor.md`.

**Bug relatado pelo dono e corrigido (16/11):** ele apertava em "Chegou do
fornecedor" e "nada acontecia". O botão funcionava — o painel abria **no fim da
página** (a lista tem 239 linhas e mais de 580 mil caracteres), fora da vista.
Reproduzido em produção com navegador (clique abre o painel, zero erro de JS).
Agora os painéis de retorno e de abatimento abrem como **modal na frente**
(`e0b9672`). Verificado em produção: painel no topo da tela, sem erro de console.

**Testes desta rodada:**

- `lib/trocas-regras.ts` (`decidirPerdaRetorno`) — a decisão "vira perda ou não"
  virou função pura, testável, e `test/trocas.test.ts` cobre **14 casos**
  (mesma peça, dentro da tolerância, exatamente no limite, um centavo acima, mais
  cara, quantidade > 1, tolerância zero/inválida, custo inválido, fração de
  centavo). Total do projeto: **220 testes de lógica**.
- **9 testes de erro de propósito na tela em produção** (`erros-propositais`):
  troca já fechada não mostra o botão de retorno; modal abre na frente; "voltou
  outra peça" sem escolher a peça recusa com mensagem; busca com 1 letra pede 2;
  busca sem resultado não quebra; cancelar fecha; modal de abatimento abre e
  mostra a dívida aberta; zero erro de JS. **9 de 9 OK.**

**Achados no dado (o que falta arrumar):**

- **O cadastro de fornecedor NÃO está duplicado** (conferido por id em 16/11):
  H2O, ADL, ZL e INOVA têm **um id cada**. O que está duplicado é o **texto
  gravado em `trocas.fornecedor_nome`**, congelado no dia da classificação, antes
  de o cadastro ser renomeado. Corrigido no código: dívida/abatimento filtram por
  `pessoa_id`, e o painel e o script agrupam por id (mostram aviso quando o nome
  gravado difere do cadastro) — commit `ab4da13`.
- **Cadastro "TROCAS ADL" juntado no ADL (16/11, autorizado pelo dono):** ele
  tinha 2 notas de entrada de verdade (#35 R$ 4.441,81 de 23/09 e #82
  R$ 2.050,32 de 21/10) e não era só cadastro de troca. As notas passaram para o
  ADL (`69d6bb51…`) e o cadastro foi desativado. Compras do ADL: R$ 95.945,81
  (15 notas) → **R$ 102.437,94 (17 notas)**. Backup e desfazer em
  `docs/registros-banco/junta-trocas-adl-no-adl-2026-11-16.json`.
- **28 peças (R$ 1.946,57) sem fornecedor definido** — não dá para cobrar.
- **0 de 225 trocas abatidas** na dívida: o recurso existe e ninguém usa.
- **2 peças para mover** — resolvido: FRONTAL IPHONE 15 PRO MAX voltou para o
  fundo (Teresópolis estoque 0 → Petrópolis estoque 1). FRONTAL SAMSUNG A36 e A16
  entraram em Teresópolis estoque, mas hoje estão **0 lá** (já saíram por venda ou
  transferência) — nada a mover.

**Última atualização anterior:** 15/11/2026 (dívida de fornecedor fechando o mês 11, rastro de PIX no fechamento e Reposição paginada).

## Nesta rodada (13–15/11/2026)

**Dívida de fornecedor fecha em 103.014,16** — exatamente a planilha do dono
(13/11 10h): ADL 23.283,68 · PLANETA 12.555,96 · H2O 29.144,32 · ZL 2.786,50 ·
INOVA 35.243,70. Três consertos no caminho: ADL conciliou 581,00 (pagamento que
estava no Financeiro sem abater nota — `1c7da99`); INOVA rateada por loja
conforme estoque de ACESSÓRIOS (`296f3b9`, depois de o dono mostrar que o
crédito de −251,60 é abatimento real de trocas antigas — `b81c421`); trava nova
em Trocas: não gera crédito acima da dívida aberta (`08f61da`). Registro em
`docs/registros/2026-11/baixa-de-pagamento-em-nota.md`.

**PIX do dia no fechamento agora deixa rastro** (`2bb6734`): ao fechar o caixa,
o app grava em `caixas.pix_resolucao` o que resolveu por fornecedor (valor,
comprovantes, janela) — "os PIX fecharam" virou prova, não reconstrução.
Coluna em `supabase/migrations/2026-11-13-caixa-pix-resolucao.sql` (**aplicada**;
ainda sem fechamento novo para gravar). Os 3 abatimentos de PIX de cliente feitos
**depois** do snapshot da planilha explicam a diferença ao centavo: H2O −1.202,00
(115,00 em 13/11 + 1.087,00 em 14/11) e ADL −280,00 (13/11) = −1.482,00. App hoje
em 101.532,16. **A planilha é a fonte de segurança e é conferida por humano — o
dono não quer edição pelo agente.**

**ADL 440,40 — encerrado de verdade.** O número do checkup da madrugada era
errado: o fechamento de 12/11 abateu 440,40 (435,20 + 5,20) e a noite abateu
3.599,00 = 4.039,40, igual ao que o app resolveu; os 53,60 de 18:33 foram para a
sessão seguinte. Prova: dívida ADL hoje 23.003,68 = planilha − 280,00 (único
abatimento pós-snapshot). Detalhe do bug de código (regra "já abatido" por dia
UTC → agora por sessão do caixa, `c2b3c20`) em `baixa-de-pagamento-em-nota.md`.

**Next 16.2.11** (`1974c13`): fecha as CVEs da faixa 16.2.6 (bypass de proxy,
DoS em Server Actions, e mais três) — sem mudança de comportamento.

**Reposição paginada** (`9c17b00`): lista padrão 1,24 MB → **0,33 MB**; "ver
todos" 2,87 MB → **0,33 MB**; páginas de 100 com o `Paginacao` do sistema;
warm ~1,9s. As "pesadas" do smoke (Contas 8,4s, Promoções 5,4s, Descontos 10s)
eram **cold start do Vercel** — warm: 0,8–1,3s.

**56 fiados sem `pessoa_id` — encerrado, nunca foi pendência.** A régua oficial
(`scripts/conferir-fiado-por-cliente.mjs`) mostra 56/56 ligados ao cliente
**pela venda** e **0 sem dono identificável**. O defeito de origem (fiado nascer
sem `pessoa_id`) foi corrigido em 27/10 (migration
`20261027200000_finalizar_venda_fiado_com_pessoa.sql` + `ebe9cc6`). Virou
armadilha nova no `AGENTS.md` §9: achado antigo não volta como pendência viva.

**Check-up 15/11** (`docs/registros/2026-11/checkup-15-11.md`): 85 telas sem
erro de console/500 (única bandeira: impressão sem `?id=`, falso positivo);
CRUD real (categorias e depósitos) criar → editar → excluir com **0 restos**;
invariantes do mês 11 = **46 OK / 0 falha**; `tsc` = 0; **206 testes**.

**Verificado nesta rodada:** `tsc` = 0 · 206 testes · smoke 85 telas · CRUD
real com limpeza · invariantes · deploy 28afbbf (app) e 32ab1ae (docs) no ar.

**Fechamento do dia (15/11, fim da rodada):**
- **`conta_id` nulo resolvido** (`705f538` + backfill): fiado recebido em PIX
  pelo botão "Pago" do Financeiro agora recebe a conta (PIX → banco da loja ·
  dinheiro → cofre); as 6 linhas antigas ganharam conta (PagBank +67,00 ·
  TON Teresópolis +260,49 = 327,49). As 335 notas "Venda #" sem conta são
  convenção (entrada conta em `pagamentos_venda`). Revisão do Claude Code:
  seguro — o recebimento da gaveta é separado e não duplica no saldo.
- **Revisão externa dupla:** Claude Code + Antigravity (Gemini) — ambos
  "seguro para financeiro". As falhas iniciais do Antigravity eram o **sandbox
  do shell cortando o TLS/streaming do `agy`** (não era rede).
- **Contas adicionais:** já existe (Contas → aba Contas → "+ Nova conta"), com
  tipo/origem, saldo inicial, chave Pix e dados bancários — testada ao vivo
  (criar, aparecer nos Saldos, excluir; 0 restos).
- **Sandbox do DSH:** patch de perfil gravado (`danger-full-access` + approval
  `never`) — vale para as próximas sessões a partir do próximo start do app.
  Nesta sessão continua workspace-write.
- Checklist de fechamento: `tsc` 0 · 206 testes · 85 telas OK (só o falso
  positivo da impressão) · invariantes do mês 11: 46 OK / 0 falha.

## Rodada de 17/11/2026

**Bug do desconto no fiado (achado pelo dono).** Ele perdoou R$ 55,00 do Luís
Paulo pelo app e a tarja continuava no nome — a tarja é do CADASTRO
(`nao_vender`), não some quando a dívida é perdoada. Investigando, apareceu bug
maior: a ação do desconto grava a despesa ("Desconto concedido"/"Perda com
fiado") com `lancamentos.criado_por` — coluna que existia só no código. O insert
falhava em silêncio: a dívida era perdoada e o valor **sumia do resultado do
mês**. Conferido: 8 descontos sem despesa entre 13 e 17/11 = **R$ 415,40**.
Conserto: migration `2026-11-17-lancamentos-criado-por.sql` (aplicada) +
backfill das 8 despesas. Backup:
`docs/registros-banco/2026-11/backup-desconto-sem-despesa-*.json`. Armadilha nova
no `AGENTS.md` §9.

**Cadastros gerais (etapa aberta pelo dono, um por vez).** DANIEL FERREIRA DA
SILVA e LUIS PAULO FERREIRA DOS SANTOS FILHO aplicados: nome limpo + não vender
+ motivo + A Receber real (o Luis Paulo depois foi perdoado pelo app e a tarja
limpa; a observação registra o perdão). Lista e regras no item 8 das pendências.

**PDV com letras garrafais:** "🚫 NÃO VENDER" e "⚠️ Já deve" maiores e em negrito
(`d89e594`) — o aviso não pode passar batido no balcão.

**Ferramenta:** dívida de anotação antiga nasce **sem loja** — sem loja o F9 não
lista (filtra pela loja do caixa) e a tela Fiados esconde para usuário restrito.
Linkar a loja resolve (Luís Paulo = Petrópolis, provado pelas vendas dele).

**Bateria autônoma do fim da rodada (17/11, sem o dono):**
- **Erros/robustez:** `test/robustez.test.ts` **81 casos** (entrada inválida,
  NaN/negativo, datas quebradas) + 14 casos de erro da Troca — **95 checks** ≥50.
- **Palavras erradas:** 10 telas reais × 7 padrões = **70 checagens, 0
  problema** (sem mojibake, sem `undefined`/`null`/`NaN` de texto, sem erro em
  inglês); varredura de fonte em **401 arquivos: 0 mojibake**.
- **Funcionalidade:** **220 testes** de lógica (6 arquivos) + smoke de **85
  telas** (só o falso positivo da impressão) + invariantes do mês 11 **46 OK /
  0 falha**.
- **Últimas 10 mudanças:** cada commit verificado (ver `checkup-15-11.md` e
  registros desta rodada) — nada destoando; o diff não commitado de
  `lib/pix-do-dia.ts` é **só comentário** de outra sessão (não é nosso, não mexi).

## Rodada de 12/11/2026 — RH, ponto e conferência de horas

**RH — desligamento virou um ato.** Preencher a data de demissão em Usuários e
salvar já desliga a pessoa de tudo: sai da folha, da escala, do espelho do RH, do
login; salário e vale-transporte zerados. O perfil **não** é apagado (vendas,
ponto e salários pagos apontam pra ele). Regra única em `lib/vinculo.ts`, usada
também por folha, escala, RH, lembrete de pagamento recorrente e Contabilidade.
Documento: `docs/mapa/funcionarios-desligamento.md`.

**RH — espelho de ponto por dia.** A tela só mostrava hoje; abrindo de madrugada
aparecia zerada ("ninguém bate ponto") com 207 batidas no mês. Agora tem seletor
de dia, e em dia passado quem não fechou o ponto aparece **⚠ Sem saída**.

**RH — ponto com um caminho só.** Painel e Meu Perfil passam pelo mesmo RPC
`bater_ponto` (4 tipos, sequência validada, trava de clique duplo) e a saída
fecha o banco do dia nos dois. Migration `2026-11-12-ponto-um-caminho-so.sql`
**aplicada** em produção em 12/11. Verificação:
`node scripts/teste-ponto-sequencia.mjs`.

**RH — Conferência de horas** (`/painel/rh/conferencia`): previsto (escala) ×
trabalhado (ponto) × diferença × saldo do banco, por pessoa e por mês.

**RH — correções de lógica.** Recálculo do banco não apaga mais lançamento manual
(`criado_por is null`); estagiário não acumula hora extra nem dobrada
(Lei 11.788); folha/Contabilidade/lembrete respeitam demissão; dois campos mortos
do MEI saíram da tela (`mei_valor_servico`, `mei_dia_pagamento` — nada lia).

**Decisão do dono sobre MEI (12/11/2026):** o MEI **continua** no banco de horas
(atraso, falta, hora extra) neste ano — o risco trabalhista disso está escrito no
`funcionarios-desligamento.md` e é decisão dele. Em 2027 entra a estrutura só de
MEI (item 9 das pendências, abaixo).

**Verificado nesta rodada:** `tsc` = 0 · 202 testes de lógica passando
(12 + 82 + 4 + 23 + 81) · `scripts/teste-ponto-sequencia.mjs` = 10/10 e limpeza
confirmada · migration aplicada e conferida no banco.

**Dívida de fornecedor x planilha do dono (12/11):** fecha em **111.442,26**
(ADL 27.463,68 · PLANETA 12.555,96 · H2O 32.489,12 · ZL 3.689,80 · INOVA 35.243,70).
Dois consertos no caminho: a categoria `fornecedor/mercadoria` (sem espaço) segurava
abatimento de 1.260,50, e as 12 notas pendentes que ainda baixavam por `valor_pago`
foram convertidas para a régua da nota encolhida. Registro completo em
`docs/registros/2026-11/baixa-de-pagamento-em-nota.md`.

**Auditoria do Saúde mais honesta (12/11):** a regra "lançamento com valor zero ou
negativo" acusava a convenção do próprio app (nota zerada e cancelada pelo abatimento,
e crédito de fornecedor em Mercadoria negativo). Passou a ignorar os dois casos e a
acusar só o que é anomalia: **53 recebíveis marcados como pagos com valor zero**
(51 de agosto–outubro, 2 de novembro — vendas #12266 e #12391, pagas cheias, com
"a receber" de 0,00 criado junto).

**Check-up da madrugada de 12/11 (autônomo):** relatório em
`docs/registros/2026-11/checkup-12-11.md`. 85 telas em produção, zero erro de
console/exception/HTTP 500; as três telas novas abrem. Um achado médio em aberto:
**ADL recebeu 5.462,10 de PIX de cliente hoje e só 3.599,00 abateu** (1.863,10 sem
baixa) — a baixa automática só enxerga a janela do caixa. Não corrigido: é caminho de
dinheiro. A tela de desconto na venda era a mais lenta do sistema (6,6s) e foi
otimizada para uma consulta. Script reutilizável: `node scripts/checkup-telas.cjs`.
**Foco combinado com o dono:** outubro está fora do processo ("já foi pago, valor
pequeno, irrelevante"); o alvo é **fechar novembro sem erro para o mês 12 não herdar**.

## Rodada de 07/11 — não commitada na época

Feita depois do deploy, **no disco e sem commit** (aguardando o dono):

1. **Apelidos de pessoas eliminados do projeto** (regra nova do `AGENTS.md` 1.3,
   que também ganhou porteiro no CI). 71 arquivos tocados, **só comentário e
   texto de tela**: apelido de ex-funcionária virou "equipe" (ou só a data), o
   apelido do coordenador virou o nome completo, e os três apelidos da equipe
   atual viraram os nomes completos. **O de/para está em
   `docs/mapa/glossario.md`, seção Pessoas** (este arquivo não repete apelido).
   `lib/chat-ia.ts` ficou como **exceção documentada** (é o dicionário que
   traduz apelido no chat).
2. **CI:** a checagem de apelidos (`type-check.yml`) passou a excluir
   `supabase/migrations/`, `docs/arquivo/`, `docs/registros/` e `chat-ia.ts` —
   histórico e dicionário, cada um com o motivo escrito no próprio workflow.
   Simulei a checagem aqui: **passa**.
3. **`AGENTS.md` seção 13 — Número de dinheiro:** as 4 regras de como falar de
   dinheiro e a fórmula oficial do dinheiro em espécie.
4. **`scripts/conferencia-caixa.mjs`** (novo, só leitura): confere o dinheiro em
   espécie por loja e período, caixa por caixa, com o "devia ter" x "contado".
   Rodado em Petrópolis 03–06/11: contado R$ 10.461,00 · devia ter R$ 10.464,70 ·
   −R$ 3,70 no caixa de 06/11 (o dono mandou ignorar). Nas duas lojas de
   01–07/11: +R$ 1,30 de sobra.

Verificado nesta rodada: `tsc` = 0 · **186 testes passando** · varredura UTF-8
(921 arquivos, zero quebrado) · telas Lembretes, Vendas, Relatórios, Contas e
Painel abrindo sem erro de console.

## Estado do Git

- Branch `main` publicada, tudo commitado. **Últimos (18/11):** `69ebd25` (funde o
  `frontal poco 81` no cadastro do POCO C81), `3952d64` (o "Chegou" da encomenda não
  cadastra nem dá entrada), `022e2cf` (PIX na chave da loja irmã é conta nossa),
  `dc793f6` (guia da retirada no fechamento do caixa).
- `3952d64` e `69ebd25` com CI verde no próprio commit (`tsc` + `review`).
- Últimos anteriores: `32ab1ae`
  (fiados encerrados + regra da pendência-fantasma), `28afbbf` (checkup 15/11),
  `9c17b00` (Reposição paginada), `2bb6734` (rastro do PIX no fechamento).
- **Produção com o código novo:** deploy do `main@28afbbf` confirmado (Reposição
  respondendo 0,33 MB com "Mostrando 1–100 de 529"); `32ab1ae` é só documentação.
- Histórico recente: `1974c13` (Next 16.2.11), `1c7da99` (ADL conciliação),
  `296f3b9` (INOVA rateio), `08f61da` (trava de troca), `c2b3c20` (fechamento
  "já abatido" por sessão do caixa).
- `docs/mapa/` versionado no Git (conferido em 12/11/2026: glossário e README
  são rastreados; a nota antiga dizendo que ficava fora estava errada).

## Pendências reais (por prioridade)

> **Abertas hoje (18/11):** a lista desta rodada está em "Pendências que esta rodada
> deixou", no topo do arquivo. Na lista numerada abaixo seguem abertos o item 8
> (cadastros gerais — pausado por decisão do dono) e o item 9 (estrutura MEI 2027).
> O resto está resolvido ou é nota de processo. Foco combinado: **fechar o mês 11
> limpo** para o mês 12 não herdar erro.

1. **✅ REVISÃO INDEPENDENTE CONCLUÍDA (15/11 — Claude Code + Antigravity).**
   Dois pareceres externos independentes, **ambos: seguro para financeiro** — só
   paralelização e a correção intencional de fuso do comprovante Pix; nenhum
   cálculo/soma/filtro mudou. Claude Code: achados baixos (a) `saldos-contas.ts`
   engole erro de lote (`data ?? []`) — silencioso pré-existente, o paralelismo
   só aumenta a chance; (b) `lojasPromise` sem catch em `fiados/page.tsx`;
   (c) `diaSP` devolve "Invalid Date" com entrada inválida (não ocorre na
   prática). Antigravity (plataforma da Google; agentes Gemini): parecer completo
   arquivo por arquivo, veredito literal "SEGURO PARA O FINANCEIRO". **Causa das
   falhas iniciais do Antigravity: o sandbox do shell cortava o TLS/streaming do
   `agy`** (via schannel até google.com resetava; com acesso pleno, 200/404
   normais). Rodar `agy` com acesso pleno resolve — receita em
   `docs/registros/2026-11/checkup-15-11.md`.
2. **✅ RESOLVIDO em 13/11 (`1974c13`)** — Next.js **16.2.11** no ar; as CVEs
   da faixa 16.2.6 (bypass de proxy, DoS em Server Actions e mais três) fechadas;
   build e telas conferidos.
3. **✅ RESOLVIDO em 15/11 (`9c17b00`)** — Reposição paginada em 100 por página:
   lista padrão 1,24 MB → **0,33 MB**, "ver todos" 2,87 MB → **0,33 MB**, warm
   ~1,9s. (Nota histórica: o diagnóstico anterior — `fetchAll` em série e
   builder reusado — continua valendo como referência; o corte foi a paginação.)
4. **✅ F9 HOMOLOGADO em 15/11 — produção, com reversão total.** Venda real com
   fiado (venda #13501, R$ 2,30, cliente `__QA__`) → quitação pelo F9 na tela →
   banco confere tudo (lançamento `pago`, `valor_pago` 2,30, forma "Dinheiro",
   histórico com 1 linha, movimento de caixa "Fiado recebido — __QA__CHECKUP_F9")
   → reversão: movimento e operação idempotente apagados, venda cancelada pela
   RPC `cancelar_venda`, estoque de volta a 57, **0 resíduos** (lançamentos 0,
   movimentos 0, cliente 0). Backup:
   `docs/registros-banco/2026-11/backup-f9-homologacao-*.json`.
5. **`conta_id` nulo nos lançamentos de venda — ✅ RESOLVIDO em 15/11.**
   Investigação: as 335 notas "Venda #" sem forma/sem conta são convenção (a
   entrada é contabilizada em `pagamentos_venda`; as migrations de reembolso
   dizem "só o reembolso recebe conta_id") — o saldo das Contas não lê nota de
   venda. As 118 vale e 8 dinheiro idem. **O furo real eram 6 linhas (R$ 327,49,
   04–11/11): fiados recebidos em PIX pela tela Financeiro** ("botão Pago"),
   onde `marcarPago` só resolvia conta para `tipo = pagar`. Consertos:
   (a) **código** `705f538` — `marcarPago` agora resolve conta também em
   `receber` (PIX → banco ativo da loja · dinheiro → cofre), com revisão
   independente do Claude Code (seguro para financeiro; o recebimento da gaveta
   é separado e não entra no saldo das Contas); (b) **dado** — as 6 linhas
   receberam conta (PagBank +67,00 · TON Teresópolis +260,49 = 327,49 exato),
   backup em `docs/registros-banco/2026-11/backup-conta-fiado-pix-*.json`.
   Restantes PIX sem conta: 0.
6. **Cron de salários — ✅ MANTIDO (decisão do dono em 15/11).** Job
   `pagar-salarios-sabado` (pg_cron, `0 22 * * 6` = sábado 19h de São Paulo)
   marca `pago`, com `data_pagamento` do dia, todo lançamento `pagar` pendente
   com descrição "semana de" e vencimento naquele dia. No sábado 14/11 pagou
   exatamente as 6 folhas que venciam (Erick Alves de Mattos, Isaac Bento
   Morelli, Maria Eduarda Kappler da Silva, Mariana Vila Real Castelli, Nikollas
   Bernardo Leocadio, Brunna Furtado Gonçalves — R$ 4.160,62). É registro
   contábil, não movimento de dinheiro. **Receita para funcionário novo
   semanal:** cadastrar em Usuários/RH e criar as linhas "Salário — Nome —
   semana de DD/MM" (A Pagar · Salários · vencimento sábado) no Financeiro →
   Novo lançamento; o cron dá baixa sozinho. O botão "Gerar folha" cria
   "Salário — Nome" sem "semana de" — esse o cron NÃO pega.
7. **Telas pesadas — medidas de novo em 15/11 (produção, warm):** Saúde 1,7s ·
   Fechamento do Mês 1,7s · Contas 1,3s · Promoções 0,8s · Descontos 0,95s ·
   Relatórios 1,0s. As leituras lentas do smoke (8–11s) eram **cold start do
   Vercel**, não tela lenta. Nada acima de 2s — **nada pendente aqui**.
8. **EM ANDAMENTO — Cadastros gerais: revisão de nomes (aberta pelo dono em
   17/11/2026, um por um).** Regras que saíram até aqui:
   - **Dívida mencionada no nome com dívida REAL no app** → nome limpo +
     `nao_vender` + motivo + observação + **registrar o valor no A Receber**
     (dado). **Primeiro caso: DANIEL FERREIRA DA SILVA** (era "DANIEL FERREIRA
     DA SILVA (DEVENDO R$ 199,00)") — aplicado: nome limpo, não vender + motivo
     "DEVE R$ 199,00 — cobrar antes de vender", observação histórica, A Receber
     R$ 199,00 pendente (venc. 01/08/2026). Backup em
     `docs/registros-banco/2026-11/backup-daniel-nao-vender-*.json`.
   - **Três camadas de aviso (desenho fechado em 17/11):**
     1. **Aviso interno de cuidado** — o campo antigo "Não vender" foi
        renomeado. Mesma coluna (`nao_vender`); no PDV vira tarja garrafal
        "⚠️ AVISO INTERNO · motivo"; na lista de Clientes, selo "⚠️ AVISO
        INTERNO"; **editável e apagável pelo balconista** (Clientes → editar),
        some só quando for apagado — **pagar/perdoar dívida não limpa** (de
        propósito). No balcão **avisa, não bloqueia**; no **App bloqueia** a
        compra (`a8699a6`).
     2. **Aviso na nota de venda** — campo novo `pessoas.aviso_nota`
        (migration aplicada, `70c772e`), editável no cadastro: **sai impresso
        no cupom** (automático e 2ª via) em caixa preta abaixo do nome do
        cliente, **sem mensagem interna**. Luís Paulo = "Só receber diante do
        pagamento" (testado com venda real #13933 → 2ª via conferida; cupom em
        `docs/registros/2026-11/preview-nao-vender/cupom-luis-paulo.html`).
     3. **Financeiro** — não lê nenhum dos dois campos; a matemática é
        independente (dívida se paga/perdoa pelo F9, não pelo aviso).
   - **Dívida mencionada no nome com dívida REAL no app** → nome limpo +
     `nao_vender` + motivo + observação + **registrar o valor no A Receber**
     (dado). **Primeiro caso: DANIEL FERREIRA DA SILVA** (era "DANIEL FERREIRA
     DA SILVA (DEVENDO R$ 199,00)") — aplicado: nome limpo, aviso interno +
     motivo "DEVE R$ 199,00 — cobrar antes de vender", observação histórica,
     A Receber R$ 199,00 pendente (venc. 01/08/2026). Backup em
     `docs/registros-banco/2026-11/backup-daniel-nao-vender-*.json`.
   - **Aviso no PDV em LETRAS GARRAFAIS** (pedido do dono): "⚠️ AVISO INTERNO"
     e "⚠️ Já deve R$ X em fiado" agora `font-extrabold` com borda 2 — o
     atendente não passa batido (`d89e594`). Prints em
     `docs/registros/2026-11/preview-nao-vender/`.
   - **Anotação de dívida sem dívida no app** → nome limpo; conferir caso a
     caso se a dívida é real (aí registra) ou é anotação velha (aí cai).
   - **Instrução operacional** → observação (e o PDV passa a mostrar a
     observação do cliente quando ele é selecionado).
   **Feito em 17/11 (lote 11–20 aprovado pelo dono):** nomes limpos — `J N
   MANUTENCAO CWB LTDA` (repetido), `MAURICIO FAGUNDES DA SILVA` (duplicado +
   número), `FERNANDA` (nfernanda781 repetido), `ANA CRISTINA DA SILVA STARCK`
   e `LUCIENE CRISTINA DOS REIS SALOTTI` (CPF saiu do nome), `DOUGLAS` (telefone
   saiu). Apagados (0 referência em todas as 14 tabelas que apontam para
   pessoas): CLIENTES INADIMPLENTES, "Mega Tech (NAO UTILIZAR…", 313, TROCAS
   313, HU100 ESPECIAIS. **H2 (fornecedor) foi fundido no H2O**: o pagamento de
   mercadoria pago (R$ 5.880,90) passou a apontar para o H2O e a ficha H2 saiu.
   Backup: `docs/registros-banco/2026-11/backup-cadastros-limpeza-*.json`.
   **Pendentes (o dono resolveu alguns em 17/11 e deixou estes para 18/11):**
   TRICELL 16 DE MARÇO (devendo 3.511,00) e TRICELL MR - MR CELL (devendo
   1.806,00) → só falta o **nome limpo** (o dono já pôs o aviso na nota:
   "ENTREGAR NA MR CELL" / "ENTREGAR NA TRICELL CURSO"); Luiz Gustavo (R$ 100),
   Marcio (R$ 924) e Matheus (R$ 654,50) → dívida real (registrar no A Receber)
   ou anotação velha? — o dono pôs o texto no motivo do aviso, falta o nome.
   **Feitos em 17/11:** Tatiana (aviso "Complicado — cuidado ao atender"),
   CSM CELL (instrução na nota E interna), RODRIGO PEREIRA (lembrete removido),
   BIO TECH (inativado + aviso), **ARTHUR** (nome limpo `ARTHUR RODRIGUES
   VAILLANT` + **Inativa**), Luís Paulo (perdoado, aviso na nota), Daniel.
   Backup: `docs/registros-banco/2026-11/backup-arthur-inativo-*.json`.

   Números levantados em 10/11/2026, para dimensionar quando a etapa abrir: de
   2.153 pessoas, **9 têm lembrete dentro do nome** e **18 passam de 45
   caracteres**. Nos três casos conferidos (CNN DA SEMANA QUE VEM, TATIANA DA
   SILVA COELHO (NÃO VENDER), MATHEUS MATTOS DE SOUZA DUARTE (DEVENDO
   R$654,50)), `observacoes` estava vazio, `nao_vender` falso e
   `nao_vender_motivo` vazio — o aviso existe **só** no nome, e o PDV não lê nome.

   A regra a aplicar: `nome` é só o nome; aviso, pendência, instrução e valor
   devendo vão para `observacoes` ou `nao_vender_motivo`. Com o **Não vender**
   marcado, o PDV mostra a tarja vermelha "🚫 NÃO VENDER" ao escolher o cliente
   (`app/painel/pdv/PDVClient.tsx`), que hoje nunca aparece por esse motivo.

   Candidatos já listados (o de/para é ponto de partida, **não** decisão tomada —
   cada linha com valor devido precisa saber antes se a dívida é real):

   | O que está gravado | Deveria ser | Observação |
   |---|---|---|
   | CNN DA SEMANA QUE VEM | CNN | o resto é lembrete de compra |
   | TATIANA DA SILVA COELHO (NÃO VENDER) | TATIANA DA SILVA COELHO | vira `nao_vender` + motivo |
   | LUIZ GUSTAVO DA SILVA ANDRADE (CLIENTE INADIMPLENTE - R$ 100,00) | LUIZ GUSTAVO DA SILVA ANDRADE | conferir se os 100,00 estão no A Receber |
   | MATHEUS MATTOS DE SOUZA DUARTE (DEVENDO R$654,50) | MATHEUS MATTOS DE SOUZA DUARTE | conferir se os 654,50 estão no A Receber |
   | CADASTRO INATIVADO / ARTHUR RODRIGUES VAILLANT | ARTHUR RODRIGUES VAILLANT | o "inativado" é o campo `ativo` |
   | J N MANUTENCAO CWB LTDA J N MANUTENCAO CWB LTDA | J N MANUTENCAO CWB LTDA | nome repetido duas vezes |
   | CSM CELL (SOMENTE RETIRADA E CONFERÊNCIA OBRIGATÓRIA) | CSM CELL | instrução → observações |
   | TRICELL MR - MR CELL (ENTREGAR NA TRICELL CURSO) | TRICELL MR - MR CELL | instrução → observações |

   Por que importa além da bagunça: o nome é o que casa o comprovante do PIX com o
   fornecedor no bloco "PIX do dia" e o que aparece na cobrança do cliente. Nome com
   lembrete colado atrapalha os dois. É **dado**, não código: corrigir pelo cadastro,
   com a lista na mão, um por um.

9. **MEI — estrutura própria (2027).** Decisão do dono em 12/11/2026: **neste ano
   fica como está** — o MEI continua no banco de horas (atraso, hora extra, falta)
   e ganha uma conferência de horas por pessoa (RH → Conferência de horas). Em
   **2027** montar estrutura só para MEI. O que ela precisa ter:

   - **Contrato de prestação de serviço** por pessoa: escopo (hoje só existe texto
     livre em `mei_funcoes`), valor mensal, vigência e reajuste.
   - **Fechamento mensal do MEI**: valor combinado, horas dedicadas no mês,
     diferença e o que foi combinado sobre ela. Sem vocabulário de CLT.
   - **Controle de nota fiscal** do prestador (hoje o app não tem nenhum): número,
     competência, valor e vínculo com o lançamento pago.
   - **Relatório para o contador** separando folha CLT (com encargos) de serviço
     MEI (sem encargos) — hoje a Contabilidade soma os dois no mesmo bloco.

   O risco que essa estrutura existe para reduzir está escrito em
   `docs/mapa/funcionarios-desligamento.md` (seção MEI). É decisão do dono, não do
   agente: o app só registra o que ele mandar registrar.

   Campos mortos removidos em 12/11/2026: `mei_valor_servico` e `mei_dia_pagamento`
   saíram do formulário (nada no app lia os dois). As colunas continuam no banco,
   sem uso.

10. **Nota sobre a planilha (não é pendência).** App 101.532,16 x planilha
    103.014,16 — a diferença de 1.482,00 é PIX de cliente abatido nos fechamentos
    de 13–14/11, depois do snapshot das 10h. A planilha é a fonte de segurança,
    conferida por humano; o dono decide quando/quem atualiza (decisão: o agente
    não edita). Mesma régua do capítulo "Nesta rodada".
11. **Perdas de troca sem vínculo do fornecedor — ✅ RESOLVIDO em 17/11.**
    Investigado a pedido do dono ("acho que já foi feito"): **não estava** — o
    que existia era outra coisa (abatimento por ID do cadastro, `ab4da13`, e a
    regra de perda como função pura com testes, `666d7dc`). O insert da perda
    gravava só o nome copiado na troca (que pode estar **velho** — fornecedor
    renomeado depois), sem `pessoa_id`; a conta por fornecedor não enxergava.
    Consertos: (a) **código** `ed09d1a` — os dois inserts de perda (retorno e
    abatimento) passam `pessoa_id` do cadastro e o nome ATUAL; (b) **dado** —
    15 linhas antigas linkadas (3 "H2O" + 12 "H2O FORNECEDOR" → H2O; ADL/ZL/
    INOVA idem pelo alias); 3 linhas sem fornecedor na troca ficam como estão.
    Backup: `docs/registros-banco/2026-11/backup-perda-troca-vinculo-*.json`.
    Invariante 19: **46 OK / 0 falha** no mês 11 (tsc 0, trocas 14/14).

## Nesta rodada (07/11/2026 — madrugada)

**Documentação (organização aprovada pelo dono)**

- `AGENTS.md` virou o **único** lugar das regras (inclui armadilhas, regras de
  negócio, permissões, autorização e o índice "onde mora cada informação").
- `CLAUDE.md` e `GEMINI.md` só apontam para o `AGENTS.md` (não têm mais regra).
- `README.md` reescrito curto (o antigo era o texto padrão do `create-next-app`).
- Criados: `docs/passagem-de-turno.md` (este arquivo), `docs/receitas/`
  (checkup, perf-audit, design-polish, debug, execute-plan, conselho),
  `docs/mapa/README.md` + `docs/mapa/glossario.md`,
  `docs/registros/2026-10/`, `docs/registros/2026-11/`,
  `docs/registros/analise-caixa-2026-11-03/`, `docs/registros-banco/`.
- `docs/arquivo/` recebeu 22 documentos encerrados + `docs/superpowers/` +
  os snapshots do SIGE (`docs/arquivo/dados-sige/`).
- As 6 receitas do projeto saíram dos `SKILL.md` (`.agents` e `.claude`) e agora
  moram só em `docs/receitas/` — os `SKILL.md` são ponteiros de 10 linhas.
- **Cofre Obsidian removido de todas as instruções** (`AGENTS.md`, `CLAUDE.md`,
  `GEMINI.md`, `~/.dsh/AGENTS.md`) e os 2 documentos que o projetavam foram
  apagados. Ele não é mais fonte de verdade.
- `.claude/settings.local.json`: removida a linha que tinha **senha do SIGE em
  texto puro** e as entradas obsoletas do SIGE.
- Lixo apagado: `_an1-16.py`, `_crop*.py`, `_ocr*.ps1`, `_ocr/` (5 MB),
  `graphify-out/` (13 MB gerado), `dev-log.txt`, scripts soltos de `scripts/`.
  Conferido antes: nenhum arquivo do app citava esses arquivos.

**Código (verificado, sem mudar nenhum número)**

- `app/painel/contas/page.tsx` + `lib/saldos-contas.ts`: leituras que estavam em
  fila viraram paralelas e os lotes de 300 vendas deixaram de ser sequenciais.
  **Contas: 4,0 s → 2,1 s** (mediana de 3 rodadas no dev; mesma máquina) com os
  **mesmos 10 valores** na tela (conferido contra produção, valor por valor).
- `lib/saude-financeiro.ts`: as 10 leituras da auditoria agora vão numa rodada
  só (eram dois lotes em série), e os **produtos** deixaram de ser lidos inteiros
  (8,2 mil linhas, 1000 por vez) — agora só os que aparecem com estoque
  negativo, que é o único uso. Texto da tela idêntico (5.231 caracteres, mesmos
  4 erros e 8 atenções) e **4,4 s → 3,9 s** no dev.
- `app/not-found.tsx`, `app/painel/not-found.tsx`, `app/painel/error.tsx`,
  `app/error.tsx`: antes, um link velho ou um erro de servidor mostrava a tela
  padrão do Next **em inglês** ("This page could not be found." / "Application
  error"). Agora aparece mensagem em português, com "Voltar ao painel" e
  "Tentar de novo" (dentro do painel o menu lateral continua à vista). Conferido
  local: as duas telas aparecem, zero erro de console.
- `app/painel/fiados/page.tsx`: os lotes de 100 vendas deixaram de ser buscados
  em fila (agora em paralelo) e as lojas do usuário sobem junto, não depois.
  Texto da tela idêntico (8.165 caracteres). **Ganho medido ficou no ruído**
  (1,48 s → 1,4 s no dev) — mantido por ser mais direto, sem mudar número.
- `app/painel/fechamento-mes/page.tsx`: as duas leituras de aviso ("vendeu
  depois do mês", "caixa aberto") entraram no lote principal. Texto idêntico
  (2.395 caracteres); ganho no ruído.
- 21 arquivos atualizados para os caminhos novos dos documentos
  (`scripts/*.mjs` que gravam em `docs/fechamento/...`, `lib/mercado-livre.ts`,
  `bot-whatsapp/README.md`) — antes apontariam para pasta que não existe mais.
- `AGENTS.md` ganhou a armadilha nova: `fetchAll` é sequencial e `.range()` muta
  o builder (não reusar builder em chamada paralela).

**Bug corrigido (fuso horário do comprovante Pix) — muda comportamento de
propósito:** o bot do Telegram e o bot local liam o dia do comprovante com
`String(recebido_em).slice(0, 10)`, que é o dia em **UTC**. Comprovante que
chegava **depois das 21h** caía no dia seguinte. Agora usa `diaSP` (dia de São
Paulo) em `app/api/telegram/comprovante/route.ts`, `bot/lib/util.mjs` e
`bot/lib/fluxo.mjs` (o helper `diaSP` foi criado no util do bot). Só afeta o
comprovante **sem data legível** (o dia do próprio Pix, lido do ID ou do
comprovante, continua mandando). O teste do bot provou: 22h de São Paulo →
`2026-11-07` (antes vinha `2026-11-08`); dia já em AAAA-MM-DD não muda. Ganhou
7 testes de fuso em `test/logica.test.ts` para não voltar.

**Verificado nesta rodada:** `npx tsc --noEmit` = 0 · **186 testes de lógica
passando** (12 + 67 + 4 + 22 + 81) · varredura de UTF-8 em 917 arquivos: zero
arquivo quebrado e zero mojibake · smoke local em Contas, Saúde, PDV, Estoque e
Relatórios sem erro de console · **suíte e2e: 101 de 103 testes passando**
(os 2 restantes são de ambiente, ver abaixo). **Nenhuma venda/caixa/estoque de
produção foi alterado pelos testes** (conferido: zero venda, zero movimentação
e zero registro `__QA__` deixados por eles).

**Depois do deploy, conferido em produção:** `/painel/contas` abrindo em 1,1 s
(era 2,2–2,9 s), `/painel/saude` em 1,1 s (era 1,4–1,6 s) e a Saúde continua
marcando **4 erros, 8 atenções e 5 de 17 conferidos** — os mesmos de antes. O
saldo das contas subiu em relação à leitura da madrugada (R$ 85.388,15 →
R$ 88.032,65) **porque a loja vendeu durante a manhã** (vendas #12025 a #12034
nos caixas de Petrópolis e Teresópolis), não por causa do código.

**⚠️ Cuidado ao rodar `npx playwright test`:** a suíte roda contra o MESMO banco
de produção e o teste `pdv.spec.ts` **abre caixa** (`valor_abertura: 0`) quando
não encontra um aberto, e fecha no fim — mas se o teste falhar no meio, o caixa
fica para trás. Rodando de madrugada sobrou 1 caixa fantasma (abertura 0, sem
movimento, sem venda), já apagado. **Nunca rodar a suíte com a loja aberta.**
Além disso, 30 s de timeout padrão estoura no `npm run dev` (cada rota compila na
primeira visita): rodar com `--timeout=150000`.

**2 testes e2e que falharam por ambiente (não é bug do app):**
`estoque.spec.ts:24` procura `input[name="produto_id"]` na tela Movimentar, que
mudou depois do IMEI/OS serem desligados — teste velho, precisa ser atualizado.
`pdv.spec.ts:108` (fluxo completo) depende de finalizar venda e falhou porque a
loja estava com caixa real de terceiro aberto e vendendo.

## Ferramentas deste PC

- `npm run dev` na porta 3000 pode já estar rodando em outra sessão — conferir
  com `Get-NetTCPConnection -LocalPort 3000` antes de subir outro.
- Playwright 1.62.1 com Chromium instalado. Login de teste vem de
  `TESTE_USUARIO_EMAIL` / `TESTE_USUARIO_SENHA` no `.env.local`.
- A sandbox de agente bloqueia: iniciar navegador (`spawn EPERM`), escrever fora
  do workspace e `git push`. Pedir permissão elevada quando precisar.
- **Sandbox desligado a pedido do dono (15/11):** patch de perfil
  (`~/.dsh/profiles/web/cordis.patch.yml` → `sandbox-policy.mode:
  danger-full-access` + `approval.policy: never`) — vale para **toda sessão nova**
  a partir do próximo start do app. A sessão que já estava aberta continua em
  workspace-write até reiniciar/reabrir o app. Consequência: o agente escreve em
  qualquer lugar do PC e não há prompt de aprovação.
- **Antigravity (`agy`):** o sandbox workspace-write **corta o TLS/streaming** do
  binário (o agente conecta, trabalha e a conexão "reset" na hora de devolver a
  resposta; schannel no shell dá `SEC_E_NO_CREDENTIALS` até em `google.com`).
  Rodar o `agy` direto, **com acesso pleno** (`danger-full-access`), resolve:
  `C:\Users\usuario\AppData\Local\agy\bin\agy.EXE --print "<prompt>" --add-dir
  "<projeto>" --dangerously-skip-permissions --output-format text`.

## Pendente (24/11/2026) — monitoramento de erro em uso

Código pronto, **não commitado**. Falta, na ordem:

1. **Aplicar a migration** `supabase/migrations/2026-11-24-erros-app.sql` no SQL
   Editor do Supabase. Sem ela o sistema funciona igual (tudo é silencioso), mas
   nada é gravado em `erros_app`.
2. **Criar o grupo privado do Telegram** "TecnoCell — Erros" (só o dono), pôr o
   bot como administrador e cadastrar `TELEGRAM_GRUPO_ERROS` nas variáveis da
   Vercel (opcional: `TELEGRAM_TOKEN_ERROS`; sem ela usa o token de Petrópolis).
   Sem essa variável, a tela Saúde avisa em vermelho que o alerta está desligado.
3. Só então autorização de commit/deploy (trava do dono).

Como funciona: `docs/mapa/monitoramento-erros.md`. Verificação rodável:
`node --import ./test/alias.mjs test/erros.test.ts` e
`node --import ./test/alias.mjs test/vigia-erros.test.ts` (11 testes).

Revisão independente já aplicada (2 críticos + 8 médios corrigidos): `avisado_em`
só é marcado quando o Telegram aceita; `insert` com erro agora avisa no console
(`[erros] não gravou: ...` — é o sinal de monitoramento cego); CPF/CNPJ/telefone
formatados são mascarados; a URL enviada é só o caminho, nunca a query; consulta
do vigia e da tela paginada (`fetchAll`) com `.order('id')`; grupo silenciado não
renova o próprio silêncio; cron do vigia é `*/10 * * * *` (24h).

Ajuste de ruído (pedido do dono, mesmo dia): **não existe resumo diário** —
mensagem só quando há problema. A prova de vida virou a hora da última passada,
gravada em `configuracoes` → `erros_vigia` e mostrada na tela Saúde ("último check:
há X min"; acima de 20 min ela acusa o vigia parado). Além do Telegram existe
**alerta na tela**: `components/AlertaErros.tsx`, montado no layout do painel só
para o master, consulta `GET /api/erros/novos` de minuto em minuto e mostra um
aviso no canto com link para a Saúde; a dispensa é por ocorrência
(`localStorage`), então o mesmo problema não reaparece.
