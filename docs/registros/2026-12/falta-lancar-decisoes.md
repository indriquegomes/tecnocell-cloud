# Decisões do mês 12 — itens sem lançamento no app (extrato PagBank 01 a 26/12/2026)

Lista de origem: `falta-lancar-extrato-pagbank.md`. Um item por vez, resposta do
dono anotada aqui antes de lançar.

## 1. Cef Matriz — R$ 2.242,38 (5 PIX: 04/12 R$ 950,07 · 02/12 R$ 622,74 · 02/12 R$ 313,35 · 02/12 R$ 206,62 · 10/12 R$ 149,60)

- **O que é:** imposto pago ao governo (resposta do dono, 27/12/2026: "Cef Matriz
  todas com esse nome são impostos pagos ao gov").
- **Categoria:** Impostos.
- **Loja:** as duas juntas, lançado só em Petrópolis para não contar em dobro —
  decisão do dono em 27/12/2026: "pode fazer os gastos pra 2 juntas como se for uma,
  mas só pra esse mês 12, porque em janeiro já vai estar separado".
- **LANÇADO:** 5 lançamentos `pagar`/`pago`, forma PIX, conta do PagBank, loja
  Petrópolis, em 27/12/2026 pelo `scripts/lancar-despesas-extrato.mjs`. Backup e
  DESFAZER em `docs/registros-banco/2026-12/despesas-2026-12-antes-2026-12-27T13-03-04-606Z.json`
  e `DESFAZER-despesas-2026-12-2026-12-27T13-03-04-606Z.sql`.

## 2. Pix Marketplace — R$ 891,43 (5 PIX: 03/12 R$ 68,89 · 04/12 R$ 242,59 · 16/12 R$ 133,00 · 21/12 R$ 379,16 · 26/12 R$ 67,79)

- **O que é:** compra para as lojas (resposta do dono, 27/12/2026: "todas compras pras
  lojas bota como gastos da loja").
- **Categoria:** `despesas loja` (nome exato usado no app).
- **Loja:** Petrópolis (mesma decisão do item 1 — as duas juntas, só em dezembro).
- **LANÇADO:** 5 lançamentos `pagar`/`pago`, forma PIX, conta PagBank, em 27/12/2026.
  Backup e DESFAZER em `docs/registros-banco/2026-12/despesas-2026-12-antes-2026-12-27T13-05-03-412Z.json`
  e `DESFAZER-despesas-2026-12-2026-12-27T13-05-03-412Z.sql`.

## 3. Armazém do Grão — R$ 886,44 (3 PIX: 05/12 R$ 225,80 · 18/12 R$ 64,20 · 24/12 R$ 596,44)

- **O que é:** mercado da loja (resposta do dono, 27/12/2026: "é mercado loja").
- **Categoria:** `despesas loja` (mesma régua dos itens 1 e 2 — compra para a loja).
- **Loja:** Petrópolis.
- **LANÇADO:** 3 lançamentos `pagar`/`pago`, forma PIX, conta PagBank, em 27/12/2026.
  Backup e DESFAZER em `docs/registros-banco/2026-12/despesas-2026-12-antes-2026-12-27T13-11-04-945Z.json`
  e `DESFAZER-despesas-2026-12-2026-12-27T13-11-04-945Z.sql`.

## 4. Posto Barra — R$ 680,73 (5 PIX: 05/12 R$ 91,72 · 08/12 R$ 128,29 · 16/12 R$ 130,69 · 21/12 R$ 167,41 · 24/12 R$ 162,62)

- **O que é:** combustível (resposta do dono, 27/12/2026: "é combustível pet").
- **Categoria:** Combustível.
- **Loja:** Petrópolis.
- **LANÇADO:** 5 lançamentos `pagar`/`pago`, forma PIX, conta PagBank, em 27/12/2026.
  Backup e DESFAZER em `docs/registros-banco/2026-12/despesas-2026-12-antes-2026-12-27T13-11-39-706Z.json`
  e `DESFAZER-despesas-2026-12-2026-12-27T13-11-39-706Z.sql`.

## 5. Águia Branca Transportes — R$ 591,57 (PIX de 08/12)

- **O que é:** passagem de ônibus para compras em São Paulo (resposta do dono,
  27/12/2026: "passagem unibus pra compras em sao paulo").
- **Categoria:** Gastos em São Paulo / Passagem — a mesma dos lançamentos de 03/11 e
  17/11 (`Aguia Branca Transportes S A`, PIX, "Gastos em São Paulo — passagem de ônibus").
- **Loja:** Petrópolis.
- **LANÇADO:** 1 lançamento `pagar`/`pago`, forma PIX, conta PagBank, em 27/12/2026.
  Backup e DESFAZER em `docs/registros-banco/2026-12/despesas-2026-12-antes-2026-12-27T13-12-55-801Z.json`
  e `DESFAZER-despesas-2026-12-2026-12-27T13-12-55-801Z.sql`.

## 6. Quero Passagem Viagens e Turismo — R$ 79,56 (2 PIX em 01/12: R$ 39,20 e R$ 40,36)

- **O que é:** passagem de ônibus do translado Teresópolis × Petrópolis (resposta do
  dono, 27/12/2026: "é passagem de ônibus também translado tere x pet").
- **Categoria:** Transporte — **não** Gastos em São Paulo (essa é só a viagem de compra
  em São Paulo, como a da Águia Branca do item 5).
- **Loja:** Petrópolis.
- **LANÇADO:** 2 lançamentos `pagar`/`pago`, forma PIX, conta PagBank, em 27/12/2026.
  Backup e DESFAZER em `docs/registros-banco/2026-12/despesas-2026-12-antes-2026-12-27T13-15-06-563Z.json`
  e `DESFAZER-despesas-2026-12-2026-12-27T13-15-06-563Z.sql`.

## 7. Receita Federal — R$ 486,49 (2 PIX em 10/12: R$ 354,79 e R$ 131,70)

- **O que é:** imposto, mesma natureza do Cef Matriz (dono confirmou em 27/12/2026).
- **Categoria:** Impostos. **Loja:** Petrópolis.
- **LANÇADO:** 2 lançamentos `pagar`/`pago`, forma PIX, conta PagBank, em 27/12/2026.
  Backup e DESFAZER em `docs/registros-banco/2026-12/despesas-2026-12-antes-2026-12-27T13-15-42-099Z.json`
  e `DESFAZER-despesas-2026-12-2026-12-27T13-15-42-099Z.sql`.

## 8. Cereais Bramil — R$ 330,50 (PIX de 16/12)

- **O que é:** mercado da loja, igual ao Armazém do Grão (dono confirmou em 27/12/2026).
- **Categoria:** `despesas loja`. **Loja:** Petrópolis.
- **LANÇADO:** 1 lançamento `pagar`/`pago`, forma PIX, conta PagBank, em 27/12/2026.
  Backup e DESFAZER em `docs/registros-banco/2026-12/despesas-2026-12-antes-2026-12-27T13-16-07-486Z.json`
  e `DESFAZER-despesas-2026-12-2026-12-27T13-16-07-486Z.sql`.

## 9. Tere Pão — R$ 321,11 (4 PIX: 09/12 R$ 65,46 · 14/12 R$ 112,07 · 15/12 R$ 45,44 · 23/12 R$ 98,14)

- **O que é:** padaria e lanche da loja (dono confirmou em 27/12/2026).
- **Categoria:** `despesas loja`. **Loja:** Petrópolis.
- **LANÇADO:** 4 lançamentos `pagar`/`pago`, forma PIX, conta PagBank, em 27/12/2026.
  Backup e DESFAZER em `docs/registros-banco/2026-12/despesas-2026-12-antes-2026-12-27T13-16-48-216Z.json`
  e `DESFAZER-despesas-2026-12-2026-12-27T13-16-48-216Z.sql`.

## 10. Enel Distribuição Rio — R$ 217,10 (PIX de 19/12)

- **O que é:** conta de luz (dono confirmou em 27/12/2026).
- **Categoria:** Energia/Luz. **Loja:** Petrópolis.
- **LANÇADO:** 1 lançamento `pagar`/`pago`, forma PIX, conta PagBank, em 27/12/2026.
  Backup e DESFAZER em `docs/registros-banco/2026-12/despesas-2026-12-antes-2026-12-27T13-17-08-132Z.json`
  e `DESFAZER-despesas-2026-12-2026-12-27T13-17-08-132Z.sql`.

## 11. Mooz Soluções Financeiras — R$ 197,46 (PIX de 24/12)

- **O que é:** compra (resposta do dono em 27/12/2026: "compra").
- **Categoria:** `despesas loja`. **Loja:** Petrópolis.
- **LANÇADO:** 1 lançamento `pagar`/`pago`, forma PIX, conta PagBank, em 27/12/2026.
  Backup e DESFAZER em `docs/registros-banco/2026-12/despesas-2026-12-antes-2026-12-27T13-18-02-780Z.json`
  e `DESFAZER-despesas-2026-12-2026-12-27T13-18-02-780Z.sql`.

## 12. Alcatraz Centro de Serviços — R$ 193,93 (PIX de 14/12)

- **O que é:** compra para a loja (dono confirmou em 27/12/2026).
- **Categoria:** `despesas loja`. **Loja:** Petrópolis.
- **LANÇADO:** 1 lançamento `pagar`/`pago`, forma PIX, conta PagBank, em 27/12/2026.
  Backup e DESFAZER em `docs/registros-banco/2026-12/despesas-2026-12-antes-2026-12-27T13-18-29-595Z.json`
  e `DESFAZER-despesas-2026-12-2026-12-27T13-18-29-595Z.sql`.

## 13. Casa Soraya — R$ 169,90 (PIX de 24/12)

- **O que é:** compra para a loja (dono confirmou em 27/12/2026).
- **Categoria:** `despesas loja`. **Loja:** Petrópolis.
- **LANÇADO:** 1 lançamento `pagar`/`pago`, forma PIX, conta PagBank, em 27/12/2026.
  Backup e DESFAZER em `docs/registros-banco/2026-12/despesas-2026-12-antes-2026-12-27T13-18-46-794Z.json`
  e `DESFAZER-despesas-2026-12-2026-12-27T13-18-46-794Z.sql`.

## 14. Serra Limpa — R$ 121,91 (PIX de 23/12)

- **O que é:** limpeza da loja (dono confirmou em 27/12/2026).
- **Categoria:** Limpeza (categoria própria do app, em vez de `despesas loja`).
  **Loja:** Petrópolis.
- **LANÇADO:** 1 lançamento `pagar`/`pago`, forma PIX, conta PagBank, em 27/12/2026.
  Backup e DESFAZER em `docs/registros-banco/2026-12/despesas-2026-12-antes-2026-12-27T13-19-10-321Z.json`
  e `DESFAZER-despesas-2026-12-2026-12-27T13-19-10-321Z.sql`.

## 15. Tuna — R$ 67,51 (PIX de 21/12)

- **O que é:** despesa da loja (resposta do dono em 27/12/2026: "despesa loja").
- **Categoria:** `despesas loja`. **Loja:** Petrópolis.
- **LANÇADO:** 1 lançamento `pagar`/`pago`, forma PIX, conta PagBank, em 27/12/2026.
  Backup e DESFAZER em `docs/registros-banco/2026-12/despesas-2026-12-antes-2026-12-27T13-19-47-521Z.json`
  e `DESFAZER-despesas-2026-12-2026-12-27T13-19-47-521Z.sql`.

## 16. Super Salsa Restaurante e Mercearia — R$ 39,90 (PIX de 24/12)

- **O que é:** despesa da loja (dono confirmou em 27/12/2026).
- **Categoria:** `despesas loja`. **Loja:** Petrópolis.
- **LANÇADO:** 1 lançamento `pagar`/`pago`, forma PIX, conta PagBank, em 27/12/2026.
  Backup e DESFAZER em `docs/registros-banco/2026-12/despesas-2026-12-antes-2026-12-27T13-20-07-504Z.json`
  e `DESFAZER-despesas-2026-12-2026-12-27T13-20-07-504Z.sql`.

## 17. 99 Food — R$ 34,28 (PIX de 04/12)

- **O que é:** lanche da loja (dono confirmou em 27/12/2026).
- **Categoria:** `despesas loja`. **Loja:** Petrópolis.
- **LANÇADO:** 1 lançamento `pagar`/`pago`, forma PIX, conta PagBank, em 27/12/2026.
  Backup e DESFAZER em `docs/registros-banco/2026-12/despesas-2026-12-antes-2026-12-27T13-20-26-290Z.json`
  e `DESFAZER-despesas-2026-12-2026-12-27T13-20-26-290Z.sql`.

---

Fim do bloco consumo, serviço e imposto: 17 credores, 36 itens, R$ 7.552,20 lançados.

## 18. Nikollas Bernardo Leocadio — salário de R$ 720,00 para R$ 750,00

- **O que é:** os dois PIX de R$ 750,00 (19/12 e 26/12) são o salário dele. O dono
  disse em 27/12/2026: "salário dele e foi aumentado pra 750".
- **Feito:** os dois lançamentos do app (que estavam em R$ 720,00) passaram para
  R$ 750,00, valor e valor pago. O lembrete "Pagamento: Nikollas Bernardo Leocadio",
  que é onde mora o valor da semana dele, passou de R$ 720,00 para R$ 750,00 — as
  próximas semanas já saem nesse valor.
- **Não mexi:** `perfis.salario` dele está zerado (0), porque quem é pago por semana
  não entra na folha mensal; se eu escrever 750 ali, o RH passa a mostrar ele como
  funcionário de R$ 750,00 por mês.
- **Backup e DESFAZER:** `docs/registros-banco/2026-12/nikollas-salario-750-antes-2026-12-27T13-22-00-105Z.json`
  e `DESFAZER-nikollas-salario-750-2026-12-27T13-22-00-105Z.sql`.

## 19. Vitória Ranyelle de Paiva Silva — R$ 522,56 (PIX de 01/12)

- **O que é:** faz parte da rescisão dela (resposta do dono, 27/12/2026: "foi da
  recisao"). A rescisão de R$ 3.336,84 já estava lançada em 30/11; este PIX é a parte
  que saiu no dia seguinte.
- **Categoria:** Salários / Rescisão — igual aos outros lançamentos dela.
  **Loja:** Teresópolis (a loja dela; o dinheiro saiu da conta PagBank principal).
- **LANÇADO:** 1 lançamento `pagar`/`pago`, forma PIX, em 27/12/2026.
  Backup e DESFAZER em `docs/registros-banco/2026-12/despesas-2026-12-antes-2026-12-27T13-24-19-522Z.json`
  e `DESFAZER-despesas-2026-12-2026-12-27T13-24-19-522Z.sql`.

## 20. Lucas Da Silva Mello — R$ 793,00 (2 PIX: 11/12 R$ 394,00 · 24/12 R$ 399,00) + categoria corrigida

- **O que é:** pagamento semanal de freelancer de motoboy, não salário (resposta do
  dono, 27/12/2026: "ele nao e salario e sim pagamentos semanais de free lance pra moto
  boy e ja tem, essa categoria se estiver errado conserte").
- **Feito:** (1) os dois PIX viraram lançamentos novos na categoria `motoboy`, loja
  Teresópolis; (2) os 5 lançamentos que estavam como Salários foram reclassificados
  para `motoboy` — 22/11 R$ 670,00, 28/11 R$ 816,00, 10/12 R$ 900,00, 13/12 R$ 786,00
  e 26/12 R$ 700,00. Nenhum valor mudou, só a categoria (total do mês não mexe).
- **Backup e DESFAZER:** `docs/registros-banco/2026-12/despesas-2026-12-antes-2026-12-27T13-26-09-454Z.json`,
  `DESFAZER-despesas-2026-12-2026-12-27T13-26-09-454Z.sql`,
  `lucas-categoria-motoboy-antes-*.json` e `DESFAZER-lucas-categoria-motoboy-*.sql`.

## 21. Rafael Thomaz De Souza — R$ 392,00 (PIX de 12/12) — NÃO lançar

- **O que é:** motoboy novo (resposta do dono, 27/12/2026: "ele e um novo motoboy faz o
  cadastro dele igual ao lucas mas nao lancca nada dele pq eu estava pondo o tootal no
  cadastro do lucas").
- **Feito:** cadastro criado igual ao do Lucas da Silva Mello — usuário
  `rafaelmotoboytec`, perfil com cargo MOTOBOY, permissão `motoboy`, loja Teresópolis,
  vínculo MEI, motoboy variável, adicional loja R$ 2,00 e extra R$ 5,00, e lembrete de
  "Pagamento: Rafael Thomaz De Souza" todo sábado às 05:00, ligado ao perfil dele. Foi
  gerado convite de 7 dias para ele definir a senha.
- **Não lançado de propósito:** o PIX de R$ 392,00 de 12/12 fica fora, porque o
  pagamento dele já foi somado no total que o dono lançou no cadastro do Lucas.
- **Backup e DESFAZER:** `docs/registros-banco/2026-12/cadastro-rafael-motoboy-*.json`
  e `DESFAZER-cadastro-rafael-motoboy-*.sql`.

## 22. João Miguel Correa De Melo — R$ 285,00 (PIX de 04/12)

- **O que é:** motoboy freelance **sem cadastro** no app (resposta do dono,
  27/12/2026: "motoboy também só que free lance sem cadastro manda pra cat
  transporte").
- **Categoria:** Transporte (escolha do dono, no lugar de `motoboy`, que é a dos
  cadastrados). **Loja:** Petrópolis, conta PagBank principal.
- **LANÇADO:** 1 lançamento `pagar`/`pago`, forma PIX, em 27/12/2026. Backup e DESFAZER
  em `docs/registros-banco/2026-12/despesas-2026-12-antes-2026-12-27T13-38-16-956Z.json`
  e `DESFAZER-despesas-2026-12-2026-12-27T13-38-16-956Z.sql`.

## 23. Rafael Thomaz de Souza — R$ 298,00 em dinheiro (sábado 26/12)

- **O que é:** pagamento de motoboy em dinheiro, feito com dinheiro de contas que ele
  recebeu na rua; pela palavra do dono, "só vai ser computado na segunda"
  (27/12/2026: "sabado de contas que ele recebeu na rua que so vai ser computado na
  segunda tenha cuidado pra nao ar erro no cx").
- **Categoria:** `motoboy`, forma Dinheiro, **sem conta** e **sem movimento de caixa** —
  o dinheiro não saiu da gaveta da loja, então o caixa do dia 26/12 não muda e a
  conferência do caixa continua fechando.
- **LANÇADO:** 1 lançamento `pagar`/`pago`, forma Dinheiro, conta vazia, em 27/12/2026.
  Backup e DESFAZER em `docs/registros-banco/2026-12/despesas-2026-12-antes-2026-12-27T13-39-49-285Z.json`
  e `DESFAZER-despesas-2026-12-2026-12-27T13-39-49-285Z.sql`.

## 24. Comissão, meta e adicional — R$ 915,69 (4 PIX em 19/12)

Brunna Furtado Gonçalves R$ 239,00 · Mariana Vila Real Castelli R$ 239,00 · Maria
Eduarda Kappler da Silva R$ 239,00 · Isabella Beatriz Ferreira de Assumpcao R$ 198,69.

- **O que é:** valores fora do normal do pagamento semanal, referentes a comissão,
  meta e adicional por irem fazer trabalho extra em Teresópolis (resposta do dono,
  27/12/2026).
- **Categoria:** Comissão — mesma dos lançamentos de comissão de novembro, sem
  subcategoria. **Loja:** Petrópolis (a loja delas), conta PagBank principal.
- **LANÇADO:** 4 lançamentos `pagar`/`pago`, forma PIX, em 27/12/2026. Backup e
  DESFAZER em `docs/registros-banco/2026-12/despesas-2026-12-antes-2026-12-27T13-42-21-951Z.json`
  e `DESFAZER-despesas-2026-12-2026-12-27T13-42-21-951Z.sql`.

## 25. Johnatan Gonçalves Lopes — R$ 194,00 (PIX de 13/12)

- **O que é:** ele é **cliente** (`pessoas`, tipo cliente), não funcionário. Em 12/12
  houve devolução de R$ 194,00 com crédito na conta dele e, um minuto depois, estorno
  desse crédito com a anotação "sem devolução de dinheiro" — mas o dinheiro saiu em
  PIX no dia 13/12.
- **Regra do dono (27/12/2026):** "sempre procura no app pra saber se é cliente, e
  sendo cliente provavelmente foi estorno de compras devolvidas: cruza com as
  devoluções e lança no lugar correto".
- **Feito:** lançada despesa de R$ 194,00 em Devolução ao cliente, PIX, conta PagBank
  principal, 13/12, ligada à devolução; e a devolução `3bcf149c` passou de
  `credito_conta` para `pix` com reembolso de R$ 194,00 na conta PagBank (os dois
  lançamentos dele de 04/12, R$ 70,00 e R$ 303,00, seguem o mesmo desenho).
- **Backup e DESFAZER:** `docs/registros-banco/2026-12/despesas-2026-12-antes-2026-12-27T13-49-19-672Z.json`,
  `DESFAZER-despesas-2026-12-2026-12-27T13-49-19-672Z.sql`,
  `johnatan-devolucao-194-antes-2026-12-27T13-49-24-869Z.json` e
  `DESFAZER-johnatan-devolucao-194-2026-12-27T13-49-24-869Z.sql`.

## 26. João Vítor Maximiano França — R$ 7.192,04 (6 PIX)

Coordenador, autônomo, cadastro com salário de R$ 2.150,00. O dinheiro estava misturado
(salário, viagem de compra e dinheiro do dono). Dono confirmou em 27/12/2026 que os
R$ 4.000,00 de 04/12 (R$ 3.000,00 PagBank + R$ 1.000,00 Stone) "foi pra mim". A divisão
que fecha exatamente o total:

- **Retirada do sócio** — R$ 3.000,00 (04/12) + R$ 1.000,00 (04/12, conta Stone).
- **Salários** — R$ 1.644,04 (26/12, conta Teresópolis).
- **Gastos em São Paulo** — R$ 500,00 (02/12) + R$ 783,50 (12/12) + R$ 264,50 (21/12) =
  R$ 1.548,00 (número redondo; as duas últimas caem antes das compras de 09/12 e
  21/12 em São Paulo).
- Backup e DESFAZER: `docs/registros-banco/2026-12/despesas-2026-12-antes-2026-12-27T13-58-46-082Z.json`
  e `DESFAZER-despesas-2026-12-2026-12-27T13-58-46-082Z.sql`.

## 27. AliExpress (AIBR Instituição de Pagamento) — R$ 1.619,56 (9 PIX) e Pix Marketplace — R$ 128,41

- **O que é:** compras da loja no AliExpress — a AIBR Instituição de Pagamento
  (CNPJ 32.246.162/0001-09) é quem recebe o PIX do AliExpress. Conta Stone.
- **Categoria:** `despesas loja`, loja Petrópolis, conta Cartão Petrópolis (Stone).
- **LANÇADO:** 10 lançamentos em 27/12/2026. Backup e DESFAZER em
  `docs/registros-banco/2026-12/despesas-2026-12-antes-2026-12-27T13-59-28-841Z.json`
  e `DESFAZER-despesas-2026-12-2026-12-27T13-59-28-841Z.sql`.

## 28. Rafael Monteiro Wendling — R$ 36,90 (PIX de 11/12)

Achado pela conferência das devoluções: o app já dizia reembolso em PIX e o dinheiro
saiu do PagBank, mas não havia despesa lançada. Lançado em Devolução ao cliente e
ligado à devolução `4c876305`. Backup: `despesas-2026-12-antes-2026-12-27T13-51-59-321Z.json`.

## 29. Endrieli Da Silva Franca — R$ 12.300,00 (PIX 02/12 R$ 300,00 e 03/12 R$ 12.000,00)

Dono confirmou em 27/12/2026: "sim foi meu". Lançado em Retirada do sócio. Backup e
DESFAZER: `despesas-2026-12-antes-2026-12-27T14-02-59-608Z.json` e
`DESFAZER-despesas-2026-12-2026-12-27T14-02-59-608Z.sql`.

## Pendências que sobraram (sem explicação no app nem nas três contas)

- **Jessica Beck Blaezer — R$ 242,00 (02/12).** Não existe no app: nem cliente, nem
  funcionária, nem lançamento. Dono disse em 27/12/2026 que não sabe quem é.
- **Rafael Dos Santos — R$ 157,00 (19/12).** É cliente, mas as devoluções dele (R$ 142,00
  em 18/12, R$ 47,00 e R$ 76,00 em 19/12) foram todas em crédito na conta e já usadas ou
  estornadas. Nenhuma vale R$ 157,00.
- **Ailson Marques Da Silva — R$ 104,00 (11/12).** Vem com CPF 12.716.377 no extrato; não
  é cliente cadastrado nem funcionário.
- **Edivaldo Justino Da Silva — R$ 13,05 (19/12).** É cliente; não tem devolução em
  dezembro (tem fiado de R$ 65,25 pago em 18/12 e desconto de R$ 21,75).
- **Leonardo Rocha — R$ 87,00 (18/12): problema no app, não no extrato.** A devolução
  `0a1456ab` está marcada como reembolsada em PIX, mas esse dinheiro não saiu de nenhuma
  das três contas nem do caixa de dezembro.
- **Cancelamento de venda R$ 578,14 (Teresópolis, 16/12):** não é despesa, é venda que
  voltou; não entra em lançamento.
- **CDB Cofrinho Turbinado R$ 11.890,00 (02/12):** aplicação, dinheiro guardado, não é
  despesa do mês. Dono confirmou em 27/12/2026 que o app do banco faz isso sozinho e que
  era dinheiro do mês anterior separado para não misturar — não entra em nada.

## 30. Arnaldo Motoboy — R$ 199,00 (devolução de 05/12, PIX de 07/12)

O alarme do conferente ("crédito em conta E dinheiro pago") era falso: o crédito de
R$ 199,00 foi estornado 15 minutos depois (05/12 17:58) e o dinheiro saiu em PIX de
07/12 para Arnaldo Ribeiro Tavares Filho, como o próprio lançamento dizia. O dono disse
em 27/12/2026 que ele é motoboy freelance e não sabe se o valor foi pagamento de
cliente, compra dele ou pagamento a ele.

**Feito:** a devolução `913e3117` passou de `credito_conta` para `pix` (reembolso
R$ 199,00 na conta PagBank) e o lançamento `7fc7c08f` foi ligado a ela — mesmo desenho
do Johnatan Gonçalves Lopes. Nenhum valor mudou. Backup e DESFAZER em
`docs/registros-banco/2026-12/arnaldo-devolucao-199-antes-2026-12-27T14-07-53-641Z.json`
e `DESFAZER-arnaldo-devolucao-199-2026-12-27T14-07-53-641Z.sql`.

## 4 estornos de crédito ainda pendentes no app (R$ 454,00)

Conferido nas três contas de dezembro (PagBank, Teresópolis e Stone): nenhum deles foi
pago. Continuam em aberto no app — Luanna Mayara R$ 4,00 (02/12), Lucas Gabriel Dias
Santana R$ 31,00 (04/12), Banca do Paulinho R$ 120,00 (18/12) e Miranda Cell Petrópolis
R$ 299,00 (26/12).

## Cruzamento dos motoboys (Lucas Da Silva Mello e Rafael Thomaz de Souza)

Extratos de dezembro (PagBank 01 a 26/12, Teresópolis 01/12 a 26/12 e Stone 01 a 24/12):

- Lucas Da Silva Mello: 11/12 R$ 394,00 (PagBank) · 19/12 R$ 428,00 (Teresópolis) ·
  24/12 R$ 399,00 (PagBank) — total R$ 1.221,00.
- Rafael Thomaz de Souza: 12/12 R$ 392,00 (PagBank) · 19/12 R$ 450,00 (Teresópolis)
  — total R$ 842,00.
- Soma dos dois: R$ 2.063,00.

App (só no cadastro do Lucas, dezembro): 10/12 R$ 900,00 · 11/12 R$ 394,00 ·
13/12 R$ 786,00 · 24/12 R$ 399,00 · 26/12 R$ 700,00 — total R$ 3.179,00.

Diferença: o app tem R$ 1.116,00 a mais. Os R$ 394,00 de 11/12 e os R$ 399,00 de 24/12
casam com PIX. **Não existe PIX de R$ 700,00, R$ 786,00 nem R$ 900,00 em nenhuma das
três contas em dezembro** — nem saída em dinheiro no caixa (o caixa de dezembro só tem
recebimento de fiado). E os dois PIX do Rafael (R$ 842,00) não estão lançados em nome
dele.

**DECISÃO DO DONO (27/12/2026):** "foca só em dezembro, os valores nunca são os mesmos
porque eles fazem por entregas, só quero cruzar o do Lucas com o do Rafael para separar
os valores que foram pagos realmente para cada e não os que eu juntei no app".

**FEITO:**
- Lançados os 3 PIX que faltavam, categoria `motoboy`, loja Teresópolis:
  Lucas 19/12 R$ 428,00 (conta Teresópolis) · Rafael 12/12 R$ 392,00 (PagBank principal)
  · Rafael 19/12 R$ 450,00 (conta Teresópolis).
- Removidas as 3 linhas semanais que o dono tinha juntado no cadastro do Lucas e que não
  têm saída em nenhuma conta: 10/12 R$ 900,00, 13/12 R$ 786,00 e 26/12 R$ 700,00.
- Resultado: dezembro no app igual ao extrato — Lucas R$ 1.221,00 (3 PIX) e Rafael
  R$ 842,00 (2 PIX).
- Backup e DESFAZER: `docs/registros-banco/2026-12/despesas-2026-12-antes-2026-12-27T13-33-37-228Z.json`,
  `DESFAZER-despesas-2026-12-2026-12-27T13-33-37-228Z.sql`,
  `motoboys-remover-semanas-juntadas-antes-2026-12-27T13-33-43-960Z.json` e
  `DESFAZER-motoboys-remover-semanas-juntadas-2026-12-27T13-33-43-960Z.sql`.
