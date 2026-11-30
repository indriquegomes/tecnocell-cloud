# 30/11/2026 — bot do Pix parou: o projeto Google Cloud tinha sido apagado

## Sintoma

- A planilha do controle Pix não atualizava (nem os comprovantes do dia, nem o histórico do
  fechamento). O conteúdo que aparecia era o último que deu certo — por isso parecia "o mês
  todo" em vez do dia.
- No log de runtime da Vercel, todo passo da planilha caía no mesmo erro vazio:
  `TypeError: Cannot read properties of undefined (reading '0')`
  (`sheet1`, `drena/dedup`, `gravaHistorico`, `sheet corrigir`, `comprovante webhook`).
- A leitura das imagens continuava funcionando: os comprovantes entravam como `extraido`,
  com valor e Pix ID certos. Só a planilha ficava parada.

## Causa raiz

```
Google Sheets 403: Project #363565257684 has been deleted. (PERMISSION_DENIED)
```

O projeto do Google Cloud que guarda a conta de serviço do bot —
`tecnocell-hermes-ollama` (nome **automacao-financeira-tecnocell**, número
**363565257684**) — estava **apagado**. A conta de serviço
`automacao-financeira-tecnocell@tecnocell-hermes-ollama.iam.gserviceaccount.com` é a
dona das credenciais em `GOOGLE_SA_JSON`, que escrevem na planilha
(`COMPROVANTES_SHEET_ID`).

O erro não aparecia porque o código não conferia o status HTTP das chamadas ao Google:
`fetch` não lança em 4xx, então a resposta de erro virava `add.replies` indefinido e o
`[0]` estourava um TypeError sem dizer nada.

Contexto: esse projeto estava na lista de projetos "órfãos" do levantamento de ferramentas
de 29/11/2026 e foi marcado para exclusão. Ele **não** era órfão — era a base do bot do
Pix do Telegram.

## Correção

1. Projeto restaurado (a exclusão ainda estava dentro da janela de 30 dias do Google):

   ```
   gcloud projects undelete 363565257684
   ```

   Depois: projeto `ACTIVE`, conta de serviço presente e habilitada, `sheets.googleapis.com`
   e `drive.googleapis.com` habilitadas.

2. Código (para o erro nunca mais ficar mudo):
   - `lerJsonGoogle()` — toda chamada da planilha lança com status e corpo do Google.
   - `garanteAba()` — casa o nome da aba sem acento/espaço/caixa e, se a criação da aba
     falhar, relê a planilha antes de desistir.
   - commits `bdf02bc4` e `23041570`.

## Regras que ficam

- **Não apagar projeto do Google Cloud sem conferir o que usa a conta de serviço dele.**
  `tecnocell-hermes-ollama` é do bot do Pix (Telegram → planilha). Restaurar só funciona
  até 30 dias depois da exclusão.
- Planilha quebrada **não** impede a leitura do comprovante: o dado fica no banco
  (`comprovantes_pix`) e pode ser conferido por lá. A planilha é espelho.
- Ao investigar bot: `npx vercel logs --since 15m --json` mostra o erro do Google desde
  `bdf02bc4`; antes disso o log só dizia `reading '0'`.
