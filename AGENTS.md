<!--
  ESTE É O ÚNICO LUGAR DAS REGRAS DO TECNOCELL.
  CLAUDE.md e GEMINI.md só apontam para cá. Se precisar mudar uma regra, mude AQUI.
  Conhecimento de "como o sistema funciona" mora em docs/mapa/ — não aqui.
-->

# TecnoCell Cloud — regras do projeto

ERP online para comércio, varejo, prestação de serviços e indústria.
Next.js + TypeScript + Supabase + Vercel. Uso real em duas lojas de celulares:
**Petrópolis** (`e41aa9ea-820d-44d2-a04a-2e4efc8b0946`) e **Teresópolis**
(`81791d01-dc4a-485c-bbb8-f2b4cda6731c`).

- No ar: `tecnocell-cloud.vercel.app` · GitHub: `indriquegomes/tecnocell-cloud` (branch `main`)
- Módulos: Financeiro · Vendas/PDV · Estoque e compras · CRM · Ordens de serviço ·
  Relatórios · Integrações · Extras (tarefas, RH, WhatsApp, Telegram, IA)

<!-- BEGIN:nextjs-agent-rules -->
## Antes de escrever código Next.js

Esta versão do Next **não é a que você conhece** — APIs, convenções e estrutura
de arquivos podem diferir. Leia o guia da versão instalada em
`node_modules/next/dist/docs/` antes de escrever código. Respeite os avisos de
descontinuação.
<!-- END:nextjs-agent-rules -->

---

## 1. O dono manda: simples e com impacto mostrado antes

1. **UI simples e intuitiva (vale para TUDO).** Toda tela, menu, botão, coluna,
   relatório e mensagem precisa ser compreensível por QUALQUER pessoa — o dono
   não é técnico. Nome claro, linguagem do dia a dia, sem jargão, sem sigla
   interna, sem termo de contador. Antes de nomear, pergunte: "o dono entende
   isso de primeira?" Não? Simplifica ou renomeia.
2. **Análise de impacto ANTES de qualquer mudança.** A mudança interfere em
   menu, tela, relatório, fluxo ou RPC que já existe? Pode quebrar, conflitar,
   mudar número/cálculo que o dono já usa, ou confundir? Se interferir (ou
   houver dúvida): mostrar ao dono o que muda, onde aparece e qual o risco —
   ele autoriza ANTES. Nunca renomear, remover ou mudar cálculo sem autorização.
   Mudança isolada e segura: pode tocar, avisando no fim o que mudou e onde.
3. **Pessoas sempre pelo NOME COMPLETO.** Proibido apelido ou abreviação de
   nome de pessoa em qualquer lugar: respostas, documentos, comentários de
   código, textos de tela. Só isso — outras abreviações e nomes internos do
   código/banco NÃO entram nessa regra. A lista de apelidos e os nomes
   completos fica em `docs/mapa/glossario.md`, seção "Pessoas".
4. **Resposta objetiva no fim — obrigatório.** Toda resposta técnica termina
   com um bloco `Resumo.` de **até 4 linhas**, em texto puro (sem negrito, sem
   título, sem dois-pontos decorativo), respondendo nesta ordem: o que foi
   feito, o que está valendo agora (o número, quando houver) e o que falta o
   dono decidir ou fazer. Pendência entra como **pergunta fechada** ("quer que
   eu faça X?"), nunca como lista de tarefas. A análise técnica continua acima,
   completa (causa, prova, número, risco); o bloco é para ele entender em dez
   segundos sem reler o resto — dentro do resumo, nada de nome de arquivo,
   tabela ou função. Resposta que já é curta: o resumo é a própria última
   linha. Regra completa em `~/.dsh/AGENTS.md`.

## 2. Dado é real: autorização e trava de deploy

- **Produção é dado real** (uso desde 05/09/2026; migração SIGE→TecnoCell
  concluída em Petrópolis). Toda mudança em **banco, caixa, estoque ou
  financeiro** exige autorização do dono + ser reversível e auditada. Nada de
  chutar em dado real.
- **Chave PIX, conta e cadastro de chave não se trocam por conta própria.**
  Mexer em `contas.chave_pix` / `contas.titular`, em `configuracoes`
  (`pix_do_dia:<loja>`), em `pessoas.chave_pix` ou em `pessoa_chaves_pix` exige
  **ordem do dono naquele momento, com a palavra dele**. Achar divergência não é
  permissão para arrumar: relatar e esperar. Isso vale mesmo quando o dado
  parece errado pelo cadastro, porque a chave errada no lugar errado já foi
  apontada e o dono é quem sabe de quem é a conta. Trocar sem permissão e voltar
  depois deixa o PIX do dia e o abatimento do fechamento em loop, que é o que
  aconteceu em 29/12/2026: as duas contas foram trocadas e devolvidas três vezes
  no mesmo dia e o abatimento do fechamento ligava e desligava.
- **Trava de deploy — palavra-chave do dono.** Nada de commit/push/deploy de
  mudança financeira/banco nem das correções da auditoria SIGE×TecnoCell
  (desconto de vendas, canceladas, fiado, vale) sem a palavra-chave. A
  palavra-chave fica só com o dono; **nunca** gravar em repositório, nota ou
  documento.
- **Não commitar sem pedir.** Antes de qualquer commit, confirmar que o
  type-check passou (`npx tsc --noEmit` = saída 0).
- **Nunca** alterar produção, dados reais, Git remoto ou deploy sem autorização
  explícita. Nenhum subagente faz isso sem ordem do dono.
- **Nunca gravar senha, token, chave, cookie ou dado pessoal** em arquivo do
  repositório, documento ou nota.

## 3. Preservar UTF-8 sempre

Os arquivos têm acentos e emojis no código e nos comentários; corromper isso já
causou dois commits de conserto.

- **NUNCA** usar `Set-Content -Encoding utf8` no `PDVClient.tsx` (nem
  `Out-File`/`>` do PowerShell).
- Editar com as ferramentas de edição. Se precisar de script, usar Python com
  `io.open(..., encoding='utf-8', newline='')` preservando CRLF.
- Conferir depois com `file <arquivo>` — tem que dizer "UTF-8 text".

## 4. Código: ponytail (dev sênior preguiçoso)

Preguiçoso quer dizer eficiente, não relaxado. O melhor código é o que não
precisou ser escrito.

Antes de escrever código novo, parar no primeiro degrau que resolver:

1. **Precisa existir?** (YAGNI)
2. **Já existe neste repositório?** Reusar o helper/padrão que já está lá.
3. **A biblioteca padrão resolve?** Usar.
4. **Um recurso nativo da plataforma resolve?** Usar.
5. **Uma dependência já instalada resolve?** Usar — `lib/xlsx.ts` para `.xlsx`,
   **nunca** `exceljs` (trava nas exportações do SIGE).
6. **Cabe em uma linha?** Uma linha.
7. Só então: escrever o mínimo que funciona.

A escada roda **depois** de entender o problema: ler a tarefa, ler o código que
ela toca, seguir o fluxo real de ponta a ponta, e só aí subir.

- **Bug é causa raiz, não sintoma.** Procurar todos os chamadores da função e
  corrigir a função compartilhada UMA vez — remendar só o caminho do chamado
  deixa o irmão quebrado.
- Nenhuma abstração não pedida. Nenhuma dependência nova evitável. Nenhum
  boilerplate. Deleção acima de adição. Chato acima de esperto. Menos arquivos.
- O menor diff que funciona vence — mas só depois de entender. Mudança pequena
  no lugar errado não é preguiça, é um segundo bug.
- Questione pedido complexo: "precisa mesmo de X, ou Y já cobre?"
- Entre duas opções do mesmo tamanho, escolha a que trata o caso de borda.
- Simplificação deliberada com teto conhecido leva comentário `ponytail:`
  nomeando o teto e o caminho de upgrade.
- **NÃO** seja preguiçoso em: entender o problema; validação na fronteira de
  confiança (toda server action de escrita começa com `requireAuth` ou
  `requirePermissao`); tratamento de erro que evita perda de dado; segurança; e
  qualquer coisa pedida explicitamente.

## 5. Verificação (o que rodar antes de dizer "pronto")

```
npm run verificar          # O COMANDO: tsc --noEmit + todos os testes. exit 0 = pode commitar
npm run verificar:banco    # 50 invariantes no banco (só leitura; precisa SUPABASE_ACCESS_TOKEN)
npm run dev                # servidor local (porta 3000)
npx playwright test        # e2e (UI e banco)
```

- **`npm run verificar` é portão, não sugestão.** Nenhuma sessão termina com ele em
  vermelho. Um comando só existe para não haver desculpa de "rodei metade".
- **Testes de lógica:** rodam todos pelo `npm test` (a lista está no
  `package.json` → `test:logica`). **Ao criar teste novo, adicione à lista** —
  teste que não está na lista não roda no portão. O `test/alias.mjs` resolve o
  alias `@/` do tsconfig; sem ele é `ERR_MODULE_NOT_FOUND` (não há `tsx`).
- **Bug de dinheiro corrigido vira teste.** Todo defeito que mexeu com caixa,
  fiado, devolução, vale-crédito, folha ou estoque deixa **um** teste em `test/`
  que falha se o defeito voltar. O `test/gerar-folha.test.ts` é o exemplo: a folha
  duplicada virou teste e não voltou.
- **E2E:** 33 arquivos em `e2e/` (`.spec.ts` = Playwright; `.cjs` = scripts de
  banco/PGlite). Dados de teste usam prefixo `__QA__` e o próprio teste apaga.
- **`tsc` não pega erro de lógica.** Em caminho de dinheiro (PDV, caixa,
  devolução, vale-crédito), descrever o teste manual passo a passo que o dono
  roda antes de usar no balcão.
- Lógica não-trivial deixa **UMA** verificação rodável. Uma linha trivial não
  precisa de teste.
- **Sessão termina com `git status` limpo.** Arquivo alterado fica commitado ou
  revertido — nunca "para depois". Trabalho solto no working tree é trabalho que
  o próximo agente não encontra e reescreve.


## 6. Ambientes

- **Casa:** sem `.env.local` — não dá para rodar o app localmente contra o
  banco; o teste é feito no site online.
- **Loja:** tem `.env.local`, roda local.
- **Migrations do Supabase NÃO são aplicadas automaticamente.** O arquivo entra
  em `supabase/migrations/` (nome `AAAA-MM-DD-nome.sql`) e o SQL é colado no SQL
  Editor. Sempre avisar quando uma mudança depende de migration não aplicada.
  Hoje são 263 migrations — as antigas do SIGE ficam como registro histórico de
  como o banco chegou aqui: **não apagar**.
- **Git neste PC:** o backend TLS padrão (`schannel`) falha em qualquer acesso
  ao GitHub com `schannel: AcquireCredentialsHandle failed:
  SEC_E_NO_CREDENTIALS (0x8009030e)`. Já corrigido com
  `git config --global http.sslBackend openssl` — **não desfazer**. Mesmo assim,
  o `push` usa o gerenciador de credenciais do Windows, que a sandbox de uma
  sessão de agente bloqueia: empurrar commit de dentro do agente exige permissão
  elevada.
- **CI:** `.github/workflows/type-check.yml` roda `tsc` a cada push;
  `claude-code-review.yml` revisa PR e só abre PR de correção — nunca commita na
  `main`.

## 7. Estrutura

```
app/painel/<modulo>/     page.tsx (busca no servidor) + actions.ts ('use server') + *Client.tsx (interativo)
app/api/                 rotas HTTP (login, telegram, pdv/catalogo…)
components/              compartilhados; components/ui/ = primitivos
lib/                     regra de negócio pura + acesso a dados
supabase/migrations/     SQL versionado por data
proxy.ts                 middleware (Next 16 renomeou "middleware" → "proxy")
bot/  bot-whatsapp/      bots avulsos (Node, .mjs)
scripts/                 ferramenta que se repete (conferir-*, qa-*)
scripts/arquivo/         script de caso único que já cumpriu o papel (ver README de lá)
e2e/  test/              testes
docs/                    ver seção 12
```

### Helpers que já existem (usar, não reescrever)

- `lib/supabase/server.ts` — `createClient()` (sessão do usuário),
  `createServiceClient()` (service role, ignora RLS), `requireAuth()`,
  `requirePermissao(key)`, `permissoesEfetivas()`, `fetchAll`/`fetchAllIn`
  (o Supabase/PostgREST corta em 1000 linhas — sem isso os totais mentem).
- `lib/utils.ts` — `formatBRL`, `formatDate`, `hojeSP`, `diaSP`, `cn`,
  `normalizarUsuario`.
- `lib/permissoes.ts` — catálogo de permissões e mapa rota → permissão.
- `components/CampoDinheiro.tsx` (máscara por centavos), `components/BuscaLista.tsx`,
  `components/Paginacao.tsx`, `components/SubmitButton.tsx`, `components/Dica.tsx`,
  `components/icons.tsx` (ícones inline — **não** instalar `lucide-react`).
- `lib/caixa.ts`, `lib/xlsx.ts`, `lib/fechamento.ts`, `lib/escala.ts`.

## 8. RPCs do banco (a regra de negócio crítica mora no Postgres)

`finalizar_venda`, `cancelar_venda`, `registrar_devolucao`, `movimentar_estoque`,
`transferir_estoque`, `receber_nota_entrada`, `estornar_nota_entrada`,
`finalizar_pedido_app_pdv`, `dashboard_resumo`, `dashboard_faturamento_metas`,
`marcar_lembrete_feito`.

São `security definer` e atômicos. Estoque, IMEI, crédito do cliente e
lançamentos mudam **dentro** deles, com `for update` onde há corrida. Ao mexer
num RPC: copiar o corpo da **última** migration que o define, alterar só o
necessário, e conferir com `diff` que o resto ficou idêntico.

`finalizar_venda` tem uma trava: `soma(p_pagamentos) + p_credito_valor` precisa
bater com o total, senão a venda inteira é recusada.

## 9. Armadilhas conhecidas (todas já causaram bug em produção)

- **Fuso horário:** nunca `toISOString()` para data — o servidor roda em UTC e
  depois das 21h vira o dia seguinte. Usar `hojeSP()` e
  `timeZone: 'America/Sao_Paulo'`. Para data-only, `new Date(d + 'T12:00:00')`.
  **Quem reporta hora ao dono converte SEMPRE para America/Sao_Paulo.** O banco
  guarda instante em UTC de propósito (e a tela converte), então ler o campo cru
  e dizer "20:53" quando a loja marcou 17:53 é erro de comunicação — aconteceu
  várias vezes em 28/11/2026 e o dono cobrou: hora falada é hora de Brasília.
- **Data de vencimento chega como meia-noite UTC, não como `YYYY-MM-DD`.**
  `lancamentos.data_vencimento` e `data_competencia` são `timestamptz`: quem grava
  data pura recebe de volta `2026-11-02T00:00:00+00:00`, que em São Paulo é 21h do dia
  **anterior**. `formatDate` tratava isso como instante e a aba Particular mostrava
  01/11 numa conta que vence 02/11 (mesmo defeito no painel e em Relatórios, que também
  usam `formatDate` com `data_vencimento`). Desde 23/11/2026 o `formatDate` reconhece
  meia-noite UTC como DIA; instante de verdade continua convertido. Antes de exibir
  data de coluna `timestamptz`, conferir se é dia (vencimento, competência) ou instante
  (pagamento, criação) — dia nunca pode andar um dia.
- **`data_pagamento` também vinha como data pura — e isso inventa movimento em domingo.**
  A RPC `receber_fiado_reais` gravava `(now() at time zone 'America/Sao_Paulo')::date`:
  em coluna `timestamptz` vira meia-noite UTC = 21h do dia anterior em São Paulo. Em
  novembro/2026, **3.240 dos 3.998** lançamentos pagos estavam assim — e quem converte
  para o fuso do Brasil (conferência, "recebi hoje", relatório por dia) joga o pagamento
  de segunda 23/11 no **domingo 22/11**, dia em que a loja não abre (foi o falso alarme
  de 23/11). A hora real de cada baixa ficou em `historico_pagamentos` — dá para
  recuperar. Correção: migration `2026-11-24-fiado-data-pagamento-real.sql` (`now()` no
  lugar do `::date`, resto do corpo idêntico) e `scripts/consertar-hora-pagamento.mjs`
  para devolver a hora das linhas antigas. Regra: instante é instante — baixa, pagamento
  e criação gravam `now()`, nunca `::date`.
- **Ao conferir dia, trate data pura como DIA, não como instante.** Script de
  conferência que faz `new Date(campo).toLocaleDateString('...America/Sao_Paulo')`
  num campo gravado como data pura mostra o dia anterior (21h). Regra prática: se o
  valor é `...T00:00:00+00:00`, o dia é o próprio `slice(0,10)`; só converta para o fuso
  quando for instante de verdade.
- **`Intl.format` LANÇA com data inválida** (`RangeError: Invalid time value`)
  — não devolve "Invalid Date". Guarda com `Number.isNaN(new Date(x).getTime())`.
- **`proxy.ts` não pode usar supabase-js.** Ele valida o token com `fetch`
  direto no `/auth/v1/user`; o supabase-js apaga o cookie ao ver
  `AuthSessionMissing` e derruba o login no meio da venda. Ele também **apaga
  qualquer header `x-user-*` vindo do cliente** antes de setar o da sessão —
  sem isso, um atacante se passaria por outro usuário.
- **Dinheiro de verdade:** a verdade dos pagamentos é `pagamentos_venda` (venda
  mista = várias linhas), não `vendas.forma_pagamento_id`. Quem soma dinheiro
  real filtra `status = 'pago'`. Fiado é dívida e vale-crédito é abatimento de
  saldo — nenhum dos dois entra na gaveta nem no cash-in das metas.
- **Gaveta do caixa:** só dinheiro físico (`tipo = 'dinheiro'`). PIX está no
  banco, cartão na maquininha.
- **Paginação:** consulta sem `fetchAll` para em 1000 linhas e o relatório
  mente. Filtro por coluna de JOIN (`.eq('vendas.created_at', …)`) dá 400 —
  evitar.
- **Paginação sem `ORDER BY` estável DUPLICA linha — e soma em dobro.** O PostgREST
  pagina por offset: sem ordem definida, a MESMA linha pode voltar em duas páginas.
  Em 23/11/2026 isso fez a tela de Fiados mostrar `🎟️ Vale R$ 36,00` para o cliente
  AD CELL BINGEN, que tem **R$ 18,00** de saldo — e esse número entra na mensagem de
  cobrança que vai para o WhatsApp do cliente. O mesmo apareceu em FORCELL CENTRO
  (112 em vez de 56), BRUNA ALVES (220,76 em vez de 72) e HIPERCELL (173 em vez de 79).
  Duas defesas, as duas obrigatórias: (1) toda consulta paginada leva `.order()` com
  coluna única — `id` serve, `created_at` **não** serve porque empata em lote;
  (2) `fetchAll` descarta `id` repetido (rede de segurança). Quem soma dinheiro com
  `fetchAll` sem `.order()` está a uma página de distância de contar duas vezes.
- **Consulta "sem range" numa tabela grande vira consulta cega.** O PostgREST
  corta em 1000 linhas e devolve as MAIS ANTIGAS: a deduplicação de comprovante
  do bot do Telegram lia `comprovantes_pix` inteira e, depois que a tabela passou
  de 1000 linhas (meados de outubro), só enxergava setembro — duplicados
  passaram a contar em dobro sem aviso no grupo (19/11/2026). Toda leitura de
  janela em tabela que cresce precisa de filtro de data + `.range()` paginado
  (ver `comprovantesRecentes` na rota do comprovante).
- **`fetchAll` busca página por página (sequencial)** e **`.range()` MUTA o
  builder** (`return this`, não devolve cópia). Por isso: nunca guardar um
  builder fora do callback e chamá-lo duas vezes, e nunca reaproveitar o mesmo
  builder em chamadas paralelas — os dois `range` caem no mesmo objeto e volta
  dado errado. Construir a query DENTRO do callback.
- **PK TEXT sem default** (`depositos`, `formas_pagamento`, `pix_periodos`,
  `catalogo_app`): todo `insert` de criação precisa de `id: crypto.randomUUID()`,
  senão `null value in column "id"`.
- **IDs do SIGE são TEXT, não UUID:** nunca caste para `::uuid` em SQL/RPC.
- **Logout / ação destrutiva nunca atrás de `<Link>`/GET** — o Next prefetcha e
  dispara sozinho. Usar `<form method="POST">` ou botão com confirmação.
- **`next dev` com `.next` corrompido** = login preso / POST 404 em `/api/*`:
  apagar `.next` e subir de novo.
- **Arquivo novo não commitado** quebra o deploy na Vercel (build local passa):
  `git add` do arquivo novo antes de subir.
- **Coluna integer recebe `Math.round`/`parseInt`**, não `parseFloat` cru.
- **Módulo novo precisa de permissão configurável** no sistema de cargos
  (`lib/permissoes.ts`) — senão ninguém além do master entra.
- **Hidratação:** não aninhar `<button>` dentro de `<button>` (usar
  `<div role="button">`).
- **JSONB "contém":** `.contains('coluna', [{...}])` **quebra** no PostgREST
  (`invalid input syntax for type json`). O que funciona é
  `.filter('coluna', 'cs', '[{"tipo":"desconto"}]')` — com o JSON em texto. Custou
  um falso positivo na auditoria em 12/11/2026.
- **Regra de auditoria não pode acusar a convenção do app.** O conferente do Saúde
  acusava como erro três coisas que o sistema faz de propósito: nota zerada e
  `cancelada` pelo abatimento, crédito de fornecedor (Mercadoria negativa) e dívida
  perdoada por desconto (valor 0 com desconto no histórico). Antes de escrever uma
  regra nova, checar se o "defeito" não é o padrão documentado em `docs/mapa/`.
- **Regra de dinheiro não soma só uma coluna.** A regra "venda cujo total não bate
  com os pagamentos" somava `valor` e esquecia `taxa` — toda venda no cartão virava
  erro (16 vendas em novembro). O total da venda é **preço + taxa da máquina**.
- **Pendência antiga não volta como pendência viva.** Achado de checkup que já foi
  detectado/corrigido não pode ser recarregado como "em aberto" sem revalidar contra
  a régua oficial — ex.: fiado sem `pessoa_id` se liga ao cliente pela venda
  (`scripts/conferir-fiado-por-cliente.mjs`, orfão = 0). Script oficial é a fonte;
  reaproveitar o número antigo produz pendência-fantasma (foi o caso dos "56 fiados
  sem cadastro" em 15/11/2026).
- **Conferência de mês fechado é SÓ do mês — e conta de mês passado não entra na
  lista do mês corrente.** Script de conferência recebe o mês e recorta por ele
  (`data_vencimento`/`created_at` dentro do mês). A **única** coisa que atravessa mês
  é **saldo**: dívida de cliente (fiado em aberto) e saldo de vale-crédito, que são
  lidos como saldo do dia, nunca como "conta de outubro". Exemplo do erro: a
  conferência de novembro puxava estorno de 31/10 (ISEC, −R$ 230,00) e lançamentos
  desde 2026-09-01 fixo, e o dono recebia conta de mês fechado na mesa. Achado de mês
  fechado vai para `docs/registros/<ano-mês>/achados-pos-fechamento.md`, não para a
  lista do mês corrente.
- **"Desfazer pagamento" NÃO desfaz o abatimento na nota.** `marcarPago` de compra de
  mercadoria encolhe a nota do fornecedor (`abaterNaDivida`), mas
  `desfazer_pagamento_atomico` só apaga o movimento de caixa e zera `valor_pago`.
  Desfazer um pagamento de mercadoria devolve o valor como **dívida fantasma**, com o
  dinheiro fora do "já pago" — foi o que deixou a ADL R$ 4.031,40 maior em 17/11/2026.
  Antes de usar "Desfazer" em linha de mercadoria, olhar a nota.
- **Criar lançamento "já quitado" NÃO abate a nota do fornecedor.** O formulário do
  Financeiro grava a linha `pago` direto (`criarLancamento`, checkbox "quitado") e não
  passa pelo `abaterNaDivida`; só o botão **Pago** (`marcarPago`) abate. Resultado: o
  pagamento aparece no "já pago" e a nota segue cheia — foi a causa dos **R$ 11.642,29**
  da H2O em 17/11/2026 (dois pagamentos de 16/11 lançados quitados). Depois de lançar
  pagamento de mercadoria por esse caminho, conferir a nota com
  `scripts/conferir-divida-fornecedor.mjs`.
- **A dívida do fornecedor é lida de dois jeitos.** A tela do Financeiro casa por
  texto (`pessoa_nome`); abatimento, painel por fornecedor e trava de dívida filtram
  por `pessoa_id`. Linha com nome e sem cadastro aparece numa conta e não na outra. E
  o PIX de cliente que vai para o fornecedor só abate no **fechamento do caixa** —
  de manhã o número sempre parece menor. Conferir com
  `scripts/conferir-divida-fornecedor.mjs` e `scripts/pix-x-divida-fornecedor.mjs`
  (os dois só leem) antes de dizer que a dívida está errada.
- **Lançar à mão o mesmo PIX que o fechamento já abateu cria crédito fantasma.** Quem
  registra "PAGAMENTO DE MERCADORIA" com o valor do PIX do cliente (no mesmo dia, minutos
  depois do fechamento) e grafou o nome diferente da ficha — ex. `"h2o"` minúsculo, e a
  busca de cadastro é exata (case-sensitive) — não acha nota, não abate nada e o valor
  vira linha de crédito solta: a tela (por nome) desconta, o painel (por id) não. Foi
  assim que a H2O ganhou R$ 609,60 de crédito fantasma em 27/11/2026. Antes de lançar
  pagamento de mercadoria à mão, conferir o `caixas.pix_resolucao` do fechamento do dia.
- **"Gerar folha" duplica quando o vencimento muda de dia.** A action só pulava funcionário
  que já tinha salário **na mesma data** — a folha manual de 30/11 e a gerada de 28/11
  conviviam, e a conta a pagar do mês dobrava (11/2026: ~R$ 7.300 duplicados em Leticia,
  Rodrigo, Vitória e Maria Julia). **Desde 28/11/2026 a action olha o MÊS** (`lib/folha.ts`:
  soma das linhas `Salários` do mês, status ≠ cancelado; se fecha o salário do cadastro, o
  mês está coberto e não gera de novo — semanais/adiantamentos parciais não bloqueiam).
  Verificação: `test/gerar-folha.test.ts`. E o valor do cadastro (`perfis.salario`) é o
  **bruto**: a conta do funcionário deve nascer no **líquido** (INSS/FGTS em linha separada
  de Impostos).
- **Categoria do catálogo não diz de que LADO é o dinheiro.** O formulário do
  Financeiro oferece todas as categorias para os dois tipos, e algumas do catálogo
  são de **entrada** (`Vendas`, `Estorno`). Em outubro/2026 um desconto de cliente
  foi lançado como conta a pagar com categoria `Vendas` e subcategoria `Loja`:
  passou pelo porteiro (é categoria oficial) e entrou no DRE como **despesa da
  loja** — R$ 192,00 no caso do WF CELL, entre 8 linhas do mesmo tipo. Desde
  29/11/2026 `lib/validacao-lancamento.ts` (`CATEGORIAS_SO_RECEITA` +
  `erroCategoriaSoReceita`) recusa categoria de entrada em conta a pagar nos três
  caminhos de escrita manual (novo, editar, editar na linha) e a tela nem oferece
  a opção. O lugar certo: desconto de cliente é "Desconto concedido", dinheiro que
  volta para quem comprou é "Devolução ao cliente". Teste:
  `test/validacao-lancamento.test.ts`.
- **Venda de balcão sai do depósito da LOJA — o de guarda não vende.** O PDV tem campo
  de depósito no cabeçalho, e trocar para o `ESTOQUE` vendia a peça sem passar pela
  remessa. Em novembro/2026, em Teresópolis, foram **22 vendas / 24 peças / R$ 2.348,00**
  saindo do depósito de guarda (03/11 a 25/11); em Petrópolis, zero no mês (só em
  setembro). O dinheiro estava certo; o lugar não: o guarda baixava sem documento e o
  balcão ficava com saldo que não existia. Desde 29/11/2026 quem não é master vende pelo
  depósito padrão da loja — trava dupla: a tela não deixa escolher outro e o servidor
  recusa (`lib/pdv-deposito.ts`, chamado em `finalizarVenda`). Regra de operação em
  `docs/mapa/venda-e-estoque.md`.
- **A venda não deixava rastro em `movimentacoes_estoque`.** Até 29/11/2026 o
  `finalizar_venda` só alterava a quantidade em `estoque`: o histórico do produto ficava
  sem a saída por venda, a conferência por movimento nunca fechava e virava ajuste
  manual ("corrigido através da conferência"). Desde a migration
  `2026-11-29-venda-grava-saida-no-estoque.sql` cada peça vendida grava uma linha
  `saida` com observação `Venda #<numero>`. Ao conferir estoque, lembre: venda **antes**
  dessa data não tem movimento, então o histórico de período antigo não fecha por
  movimento — fecha por `estoque` + vendas.
- **O bot do Pix do Telegram vive num projeto do Google Cloud — não apagar.** A conta de
  serviço `automacao-financeira-tecnocell@tecnocell-hermes-ollama.iam.gserviceaccount.com`
  (projeto `tecnocell-hermes-ollama`, número 363565257684) é a dona de `GOOGLE_SA_JSON` e
  escreve na planilha do controle Pix (`COMPROVANTES_SHEET_ID`). Em 30/11/2026 esse projeto
  foi apagado numa limpeza de projetos "órfãos" e o bot parou de escrever na planilha — o log
  só dizia `TypeError: ... (reading '0')` porque o status HTTP do Google não era conferido.
  Restaurado com `gcloud projects undelete 363565257684` (só dá até 30 dias depois).
  Ao investigar o bot: `npx vercel logs --since 15m --json`; planilha quebrada não perde dado
  (o comprovante fica em `comprovantes_pix` — a planilha é espelho). Registro em
  `docs/registros/2026-11/bot-pix-projeto-google-apagado.md`.
- **`router.refresh()` dentro do `useTransition` depois de server action trava a tela.** No Next
  16, chamar `router.refresh()` dentro do callback do `useTransition`
  (`startTransition(async () => { await acao(); router.refresh() })`) deixa a transição pendente
  e o re-render parado esperando interação: a ação grava no banco mas a tela não muda, e todo
  botão com `disabled={pendente}` fica desligado até o F5. Foi o "buga a cada clique" da aba
  Trocas (reproduzido em 28/12/2026: POST da action 200 + GET RSC abortado duas vezes; a linha
  continuou "Aberta"). O padrão certo é o de Fiados/Vendas: `useState` de pendente + `await
  acao()` + `router.refresh()` FORA de transição. Corrigido em Trocas, Promoções (Tabelas e
  Categoria), Tabelas de Preço, Pedido e Clientes-App. Ver vercel/next.js issues #86055 e #88767.
- **Coluna nova no código sem a migration aplicada = falha silenciosa na escrita.**
  O desconto no fiado grava a despesa ("Desconto concedido"/"Perda com fiado") com
  `lancamentos.criado_por` — coluna que só existia no código, não no banco. O insert
  falhava, a dívida era perdoada e **o valor sumia do resultado do mês** (8 descontos,
  R$ 415,40, entre 13 e 17/11/2026). Regra: toda coluna que o código lê/escreve
  precisa da migration aplicada; quando um fluxo "funcionou mas não gravou a segunda
  parte", conferir `information_schema.columns` antes de acusar a regra.
- **"Desfazer" apagava o movimento mas deixava o histórico de pagamento.** O F9 do PDV
  grava uma linha por recebimento em `lancamentos.historico_pagamentos`; o
  `desfazerPagamento` só apagava o movimento do caixa e zerava status/valor_pago, e a
  linha do histórico continuava lá. Desfazer e re-quitar a mesma dívida deixava o
  histórico maior que o valor pago (25/11/2026: 68 + 23 + 68 numa dívida de 68) e
  qualquer conta que some o histórico mentia. Desde 25/11 a action limpa do histórico as
  linhas dos recebimentos que voltaram (casa valor + forma; desconto e parcial antigo
  ficam).
- **Estorno de crédito não conferia se o reembolso já tinha sido pago.** A RPC
  `estornar_credito_cliente` cancela o crédito do cliente e, quando o crédito veio de
  uma devolução, **abre uma conta a pagar pendente** — sem olhar se aquela devolução
  já tinha sido reembolsada. Em 21/11/2026 isso aconteceu com RODRIGO PEREIRA: o
  reembolso de 1.530,90 foi pago em PIX no dia 19/11, e o estorno de parte do crédito
  (280,00 + 250,00) criou **R$ 530,00 de dívida fantasma** e deixou **R$ 1.000,00 de
  crédito preso** no saldo de quem já tinha recebido. O caso do LK CELL (61,00) é o
  mesmo defeito em tamanho menor. Desde 22/11 a action `estornarCredito` confere antes
  (devolução paga pelo `devolucao_id` ou "Devolução — cliente" pago com o mesmo valor)
  e recusa com a data do pagamento. Conferência pronta para o fechamento:
  `scripts/conferir-estornos-credito.mjs <AAAA-MM>`.
- **Estorno gravado FORA da tela envenena o saldo que o PDV aplica.** O saldo de
  vale-crédito é lido **por loja** — é o teto que o PDV usa na venda. A tela grava pelo
  RPC `estornar_credito_cliente`, que copia a loja do crédito, liga o
  `estorna_credito_id` e recusa estorno que deixaria saldo negativo. Quem faz por SQL
  pula as três travas: em 22–23/11/2026 três estornos foram gravados sem `loja_id` e sem
  vínculo, o estorno caiu num balde "(sem loja)" e o crédito continuou inteiro na loja —
  RODRIGO PEREIRA aparecia no PDV com **R$ 1.025,50** de vale (real: R$ 25,50), LUIZ
  CARLOS SANTANA com R$ 67,00 e DENILSON PEÇAS com R$ 45,00 (real: zero). Ou seja: o
  cliente podia gastar crédito que não tinha. Conserto pronto em
  `scripts/consertar-estornos-sem-loja.mjs` (liga cada estorno ao crédito certo, divide o
  que cobria dois créditos, com backup e DESFAZER) e `buscarSaldoCredito` agora resolve a
  loja do estorno **pelo crédito que ele cancela**, não pela coluna da própria linha.
  Alarmes 4 e 6 do `conferir-estornos-credito.mjs` pegam a recaída.
- **H2O é STOR ONE LTDA (67.262.680/0001-92) — fornecedor, NUNCA conta nossa.** As
  nossas chaves de conta são os CNPJs das lojas: Petrópolis 38.216.415/0001-70
  ("38.216.415 JOAO VITOR MAXIMIANO") e Teresópolis 69.719.272/0001-42 ("J V M FRANCA
  ELETRONICOS"). Se `contas.chave_pix`/`titular` de uma conta ficar com o CNPJ do H2O,
  `ehContaPropria` passa a ler **todo** comprovante de cliente pagando o H2O como conta
  própria: a dívida do fornecedor não abate e o PIX do dia mostra "STOR ONE LTDA —
  N comprovantes" como se fosse dinheiro nosso. Recaída em 29/12/2026 (191 comprovantes,
  R$ 27.023,56 sem abater) e antes em 21-23/12 (155 comprovantes, R$ 20.970,30). Ao ver
  "STOR ONE LTDA" como conta própria, a primeira coisa a olhar é `contas.chave_pix` e
  `contas.titular`; chave de fornecedor inativo (`pessoa_chaves_pix.ativo = false`) dá o
  mesmo sintoma. Ver `docs/mapa/contas-e-pix.md`.
- **Não existe conta bancária por loja — a conta oficial é UMA.** O PIX de cliente das
  duas lojas encosta na **mesma conta** (no app: PagBank, a única ativa), e dela saem
  fornecedor, folha e contas fixas — é dinheiro de passagem, não saldo parado. Fonte:
  `docs/registros/2026-10/CONTEXTO-FINANCEIRO.md` (regra do dono, 26/10/2026) e
  `docs/mapa/contas-e-pix.md`. Consequência: **não "consertar"** lançamento PIX de
  Teresópolis trocando a conta por uma "conta da loja" (as contas `PIX Teresópolis`,
  `PagBank Teresópolis`, `PIX`, `TON`, `VALE CREDITO` estão inativas e são sobra) e não
  tratar "PIX de loja X sem conta própria" como erro de configuração. Em 25/11/2026 essa
  leitura errada quase virou backfill de R$ 25 mil para a conta errada.

## 10. Regras de negócio que o código sozinho não conta

- **Permissão:** o master vê tudo; cada usuário vê o que o cargo libera. RH,
  Escala, Freelancers, Relatórios, Painel Vendedor, Saúde e Contabilidade são
  master-only.
- **PIN do ponto:** 4 dígitos, padrão `1234`, trocado em Meu Perfil. É separado
  da senha de login.
- **`login_bloqueado`:** a conta compartilhada (usuário `visitante`) é bloqueada
  ao deslogar; o master libera na tela Usuários.
- **Devolução de dinheiro:** dinheiro→dinheiro só no MESMO dia da venda; outro
  dia → PIX. Venda no cartão → devolver em PIX só com liberação do master na
  hora (senha de liberação).
- **Fiado (A Receber):** nasce na `finalizar_venda` como lançamento `receber`
  preso ao cliente. Quitação é o "F9" do PDV.
- **Vale-crédito:** é uma linha de pagamento normal no PDV; a separação acontece
  no `handleFinalizar` (tira as linhas de vale de `p_pagamentos` e manda a soma
  como crédito). Mandar nos dois lugares conta em dobro; mandar só como
  pagamento não debita o saldo.
- **Metas e comissão: SÓ Petrópolis. Teresópolis não tem meta nem comissão.**
  Decisão do dono, repetida várias vezes (a última em 02/01/2027, depois de eu
  ter criado meta de janeiro para Teresópolis: "não terá mais metas e comissão em
  Tere e eu já falei isso várias vezes, grava isso aí pra não retornar"). Não
  criar `metas` nem `metas_faixas` para Teresópolis, não pôr Teresópolis em
  `time_comissao` nem em `metas_comissao:<AAAA-MM>`, e não "trazer Teresópolis de
  volta" por conta própria, nem para "fechar o mês". As metas de outubro e
  novembro de Teresópolis que estão no banco são histórico de quando existia:
  ficam inativas, não apagar. A trava é o time: a tela Metas só lista loja que
  está em `time_comissao` (chave sem mês), e a Comissão só calcula loja da escada
  do mês. Regra do cálculo em `docs/mapa/metas-e-comissao.md`; a comissão do mês
  sai na tela Financeiro → Comissão.
- **Meta batida sobe a escada do mês seguinte — QUALQUER faixa, sempre.** O mês
  que bate meta empurra o piso do mês seguinte para cima; é de propósito, para
  impulsionar a venda. O passo é **R$ 10.000,00 em cada um dos quatro pisos**, e o
  prêmio é recalculado pelo mesmo percentual da faixa (0,1% · 0,3% · 0,5% · 1% do
  piso). Não há exceção por faixa baixa: bater só a GRANADA já obriga o mês
  seguinte a subir (o dono confirmou em 02/01/2027 que dez/26 ter ficado igual a
  nov/26 foi erro dele, não regra). Escada de Petrópolis: set/26
  230.000/250.000/275.000/300.000 → out/26 240/260/285/310 → nov/26
  250/270/295/320 → dez/26 250/270/295/320 (não subiu por erro de conferência) →
  jan/27 260/280/305/330. Ao criar a meta de um mês, olhar o resultado do mês
  anterior; escada que fica igual depois de mês que bateu meta é escada errada. A
  escada mora em DOIS lugares que precisam andar juntos: `metas` + `metas_faixas`
  (tela Metas e Painel) e `configuracoes.metas_comissao:<AAAA-MM>` (tela
  Financeiro → Comissão). Teresópolis continua fora (regra acima).
- **Meta já mostrada ao time não se recalcula para trás.** O número que foi
  apresentado às vendedoras é o número que se paga, mesmo que a escada do mês
  tenha ficado errada por um erro de conferência. Decisão do dono em 02/01/2027:
  dezembro/2026 ficou na escada antiga (250/270/295/320) e no prêmio de DIAMANTE
  de R$ 1.475,00, que já tinha sido mostrado e está lançado, mesmo a escada
  correta (260/280/305/330) dando ESMERALDA de R$ 840,00. A regra da escada que
  sobe vale de agora em diante; escada errada em mês fechado e já comunicado não
  se conserta retroativamente. Corrigir o passado é pior do que conviver com o
  erro: o time já combinou dinheiro com aquele número.
- **Meta e comissão: data de pagamento em janeiro, despesa no mês da meta.** A
  conta a pagar do prêmio da meta vence **no dia 5 do mês seguinte** (o dono paga
  até o dia 5 ou antes; caindo em domingo ou feriado, vence no último dia útil
  antes) e a da comissão vence no **dia 20 do mês seguinte** (regra que já
  existia). As duas nascem com `data_competencia` no mês da meta, porque a despesa
  é daquele mês, não do mês em que a conta foi paga. Exemplo: meta e comissão de
  dezembro/2026 têm competência 31/12/2026, vencimento 05/01/2027 (meta) e
  20/01/2027 (comissão). Régua única em `lib/comissao-calculo.ts`
  (`datasDePagamento`), com teste em `test/comissao-mes.test.ts`.
- **Fechamento do mês:** fecha o mês da loja ativa e congela estoque/caixa.
  Fechar o mês errado congela número errado — conferir antes.

## 11. Agentes (DeepSeek coordena)

- **DeepSeek** (esta sessão): coordena, evita trabalho duplicado, consolida.
- **Codex**: lógica, backend, TypeScript, Supabase, SQL, segurança, correções.
- **Claude Code**: ideias, arquitetura, regras de negócio, revisão crítica.
- **Antigravity**: frontend, usabilidade, testes visuais, Playwright.
- Mudança em **financeiro, estoque, caixa, autenticação ou banco** exige
  revisão independente por outro agente.
- Receitas prontas (o que rodar e como) ficam em **`docs/receitas/`** — os
  `SKILL.md` de `.agents/skills` e `.claude/skills` só apontam para lá.

### /conselho

- Ativar só com `/conselho` ou risco crítico.
- Primeira rodada: Codex, Claude e Antigravity em paralelo, máximo 300 palavras
  cada, só o contexto relevante. Se um falhar, seguir com no mínimo dois e
  avisar.
- Dois concordando e risco baixo → sintetizar e encerrar. Divergência ou risco
  alto → segunda rodada só com os discordantes. `/conselho completo` = revisão
  cruzada completa.
- Resposta: recomendação · consenso · divergências · riscos · próximo passo.

## 11.1 Antes de reportar pendência: ler o PLACAR

- **O PLACAR é a única fonte de "o que já foi resolvido"**: `docs/registros/<ano-mês>/PLACAR.md`.
  Ler ANTES de qualquer análise, status ou lista de pendências.
- **Item `fechado` não volta como pendência.** Se os dados mostrarem o problema de novo, é
  **RECAÍDA** — reportar com a data do fato, nunca como "furo novo".
- **Medir estado por JANELA (48h ou desde o último fechamento), não por mês.** "No mês houve X"
  costuma ser histórico já consertado e vira falso-positivo.
- **Achado que não está no PLACAR como aberto: não anunciar como furo.** Perguntar ao dono (ou
  procurar o registro) antes — foi assim que "954 devoluções por teste" voltou à mesa já decidido.
- Rodar `node scripts/conferir-placar.mjs <AAAA-MM>` (e `--autoteste` quando mexer no script):
  ele imprime só ABERTO e RECAÍDA.

## 12. Onde mora cada informação

| Preciso de… | Onde está |
|---|---|
| Regras, armadilhas, permissões, autorização | **este arquivo** |
| **Onde a gente está agora** / o que falta | `docs/passagem-de-turno.md` — bloco **ESTADO ATUAL** no topo |
| Como o sistema funciona (telas, fluxos, banco) | `docs/mapa/` |
| **Régua de perda, devolução e troca** | `docs/mapa/regra-perda-e-devolucao.md` |
| **Qual migration tem a versão de uma RPC** | `docs/mapa/rpcs.md` (índice RPC → última migration) |
| Promoção de preço × brinde de campanha (tela→película, brinde único) | `docs/mapa/brindes-de-campanha.md` |
| **Regra de venda × depósito de estoque** (texto para a equipe) | `docs/mapa/venda-e-estoque.md` |
| Ideias esperando decisão (nada em andamento) | `docs/futuras-opcoes.md` |
| Um nome oficial por processo | `docs/mapa/glossario.md` |
| O que fazer agora / o que ficou pendente | `docs/passagem-de-turno.md` |
| Receita de tarefa (checkup, perf, design, debug…) | `docs/receitas/` |
| Número de um mês fechado (financeiro, auditoria) | `docs/registros/<ano-mês>/` |
| Backup de dado antes de mexer (`backup-*.json`) | `docs/registros-banco/` |
| PDF, planilha, documento do dono | `docs/registros/<ano-mês>/entrada/` |
| Assunto encerrado / texto antigo | `docs/arquivo/` |
| Marca (cores, logo, CNPJ, tipografia) | `docs/design/brand.md` |
| Referências de UI | `docs/design/referencias-ui.md` |

**Regra de ouro da documentação:** cada tipo de informação mora em **um** lugar.
Se você precisar repetir algo, coloque um link — não copie o texto.

## 13. Número de dinheiro — como falar de dinheiro sem erro

Nasceu de um erro real (07/11/2026): o dinheiro físico de Petrópolis foi
informado como R$ 8.307,10 quando o certo era R$ 8.861,00. O dinheiro estava
certo; **a comunicação estava errada** — o número era só uma parte da conta.

**A causa:** o dinheiro que entra na gaveta é gravado em **três lugares**:

| Entra | Onde fica |
|---|---|
| Venda paga em dinheiro | `pagamentos_venda` (forma `tipo = 'dinheiro'`) — **não** vira movimento de gaveta |
| Fiado recebido, sinal de encomenda | `movimentos_caixa` (`tipo = 'recebimento'`) |
| Reforço e retirada | `movimentos_caixa` (`reforco` / `retirada`) |
| Troco inicial | `caixas.valor_abertura` |

Quem soma **um** desses lugares informa um número menor e inventa um "dinheiro
que sumiu" que não existe.

### As 4 regras

1. **Um número de dinheiro só existe se vier do Fechamento de Caixa** (ou do RPC
   `calcular_valor_esperado`, que é a mesma conta). Nunca somar "extrato do
   caixa", nunca somar "recebimentos", nunca somar só pagamentos de venda.
2. **Todo número de dinheiro sai com quatro informações:** loja · período · **o
   que está dentro** (inclui troco? inclui venda em dinheiro? inclui fiado
   recebido?) · e, quando for fechamento, **quanto foi contado**. Faltou uma? O
   número não vale.
3. **Se dois números não batem, a diferença é explicada ao centavo antes de
   seguir.** Enquanto a diferença não tiver nome (venda em dinheiro, troco,
   retirada, contagem errada), a conversa não terminou.
4. **Ninguém cita apelido nem nome curto de pessoa.** Para nomear quem pediu ou
   decidiu, use o **nome completo** (tabela "Pessoas" em
   `docs/mapa/glossario.md`). Quando o que importa é a função, descreva a função:
   "a atendente", "quem fecha o caixa". **"O dono" = Indrique Gomes França
   (master)** — em documento e comentário, "o dono" sempre significa ele.

### Fórmula oficial do dinheiro em espécie no período

```
troco inicial (soma de valor_abertura dos caixas do período)
+ vendas pagas em dinheiro (pagamentos_venda, status 'pago', forma tipo 'dinheiro', pela venda)
+ fiado recebido e sinal (movimentos_caixa tipo 'recebimento', forma dinheiro)
+ reforços (movimentos_caixa tipo 'reforco', forma dinheiro)
- retiradas (movimentos_caixa tipo 'retirada', forma dinheiro)
- devoluções em dinheiro (movimentos_caixa tipo 'devolucao', forma dinheiro)
= deveria ter (esperado)   →   compare com a soma de valor_fechamento
```

Script pronto para rodar isso: `scripts/conferencia-caixa.mjs`
(`node scripts/conferencia-caixa.mjs 2026-11-03 2026-11-06`). Só lê.

## 14. Antes de qualquer mudança: é DADO, REGRA ou HISTÓRIA?

> Regra confirmada pelo dono (07/11/2026). Vale para todo pedido, de qualquer
> pessoa e de qualquer agente. Classificar ANTES de mexer.

Classifique o pedido:

- **DADO** (nomes, valores, casos específicos): vai para o **banco**, lançado
  pela tela do app. **Não muda código.**
- **REGRA** (como o app funciona): vai para o **código**, sempre **GERAL** — sem
  nome de pessoa, sem valor fixo, sem caso específico.
- **HISTÓRIA** (por que, quem pediu, contexto): vai para **`docs/`**. **NUNCA**
  em comentário de código.

Se o pedido for um **caso específico**, primeiro verifique se o app já tem uma
função geral que resolve (ex.: conta parcelada no Financeiro). Se tiver, **não
mexa no código**: indique como lançar pela tela.

Se não souber classificar, **pergunte ao dono** antes de fazer.

Consequência prática para comentário de código: comentário explica **o que o
código faz e por que aquele jeito é o certo** (armadilha, invariante, cálculo) —
nunca "quem pediu", "quem reclamou" ou a data do pedido. Isso tudo é HISTÓRIA e
mora em `docs/`.
