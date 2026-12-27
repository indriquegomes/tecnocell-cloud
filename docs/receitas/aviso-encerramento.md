# Aviso de encerramento da relação comercial — o PDF base

## Quando usar

Quando o dono decide encerrar a relação com um cliente (fiado vencido, falta de
resposta, cliente bloqueado). O aviso é **formal**, em duas páginas, assinado por
Indrique Gomes França em nome da IGTFRANCA COMÉRCIO E SERVIÇO LTDA
(CNPJ 39.682.023/0001-69).

Modelo em uso: `docs/registros/2026-12/aviso-alma-tech-corrigido.pdf` (texto de
referência em `aviso-alma-tech.txt`) — ajustado em 21/12/2026: saiu o parágrafo
de garantia das peças/encomendas e os campos `[preencher]` passaram a ser
preenchidos com os dados do cadastro (ou a linha é omitida, nunca fica em branco).

## Como gerar

```
node scripts/aviso-encerramento.mjs --cliente="NOME COMO ESTÁ NO CADASTRO"
```

- Data padrão: hoje. Para outra data: `--data=21/12/2026` (sai por extenso).
- Arquivo sai em `docs/registros/2026-12/`. Para outro nome: `--saida=arquivo.pdf`.
- O script puxa do banco, sozinho:
  - nome, CPF/CNPJ (com máscara), telefone, e-mail e endereço do cliente (linha
    omitida quando o cadastro não tem o dado);
  - cidade do aviso, pela loja da última venda;
  - saldo vencido: soma das notas `receber` pendentes, número da venda a prazo,
    vencimento, valor original, valor já pago e a data do último pagamento.
- Nossos dados fixos no script: IGTFRANCA COMÉRCIO E SERVIÇO LTDA,
  CNPJ 39.682.023/0001-69, canal 24-999619782, e-mail tecnocellpetropolis@gmail.com.

## O que confere antes de mandar

1. O texto do saldo na página 1 tem que bater com o cadastro (valor, nº da venda,
   vencimento, pago).
2. Não pode sobrar `[preencher]` no PDF.
3. Duas páginas, com a continuação dos itens legais na página 2.
4. O canhoto "Ciente e recebido em ____/____/________" continua no fim, para
   assinatura na entrega.

## Antes de mandar o aviso

- Bloquear o cadastro de tudo (bloqueado_venda, nao_vender e permite_fiado) com o
  motivo registrado em `nao_vender_motivo` — feito em 21/12/2026 no JOSÉ MIGUEL
  MAGALHAES e em 22/12/2026 no NYCOLAS SIQUEIRA FERREIRA.
- Dívida zerada? Não há o que cobrar no aviso; nesse caso não use este documento
  para perdoar dívida, ele não perdoa (`O saldo continua devido e não é perdoado
  por este aviso`).
