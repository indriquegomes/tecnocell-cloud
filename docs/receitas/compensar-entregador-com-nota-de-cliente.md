# Compensar o que a loja deve ao entregador com a nota de um cliente

> Caso real: EVANIR DE SOUZA fez entregas (R$ 130,00) e quer abater esse valor numa
> nota de cliente que ele recebeu e não repassou. O dinheiro não sai nem entra: as
> duas dívidas se anulam. O sistema não tem botão de compensação — o jeito certo é
> registrar as duas baixas em PIX, no mesmo dia, para o PagBank entrar e sair do
> mesmo valor.

## A regra

**Compensa sempre o MENOR dos dois valores.** O que sobrar segue como está: nota
maior deixa saldo com o cliente; crédito maior deixa saldo a pagar ao entregador.

**Forma de pagamento: `Compensação`** (existe no cadastro desde 30/11/2026). Ela não
mexe em conta nem em gaveta — é o único jeito de registrar isso sem inventar dinheiro.
Não use PIX nem Dinheiro aqui: as duas gravam movimento e o caixa acaba acusando sobra.

## Valor IGUAL (ex.: 130,00 e 130,00)

1. **Registrar o crédito do entregador** — Financeiro → **+ A Pagar**
   - Descrição: `Entregas — Evanir de Souza — compensado na nota do cliente <NOME>`
   - Cliente/Fornecedor: **EVANIR DE SOUZA** · Categoria: **Frete / Entrega**
   - Valor **130,00** · vencimento **hoje** · deixar **pendente**
2. **Baixar a nota do cliente** — F9 do PDV (ou Financeiro → A Receber → Marcar pago)
   - Forma **Compensação** · valor **130,00** · histórico: `Recebido em compensação — Evanir de Souza`
3. **Baixar a linha do entregador** — Financeiro → A Pagar → Marcar pago
   - Forma **Compensação** · valor **130,00**

Resultado: nota fora do A Receber, A Pagar do entregador fechado, PagBank igual,
gaveta intocada, nada aparecendo como "PIX sem comprovante".

## Valor DIFERENTE

**Nota MAIOR que o crédito** (nota 200, crédito 130)
- Nota: baixar **130** pelo **F9 do PDV** — o "Marcar pago" do Financeiro quita a linha
  inteira e comeria os 200.
- Entregador: baixar **130** (fecha a linha dele).
- Sobra: **70** em aberto com o cliente. É isso mesmo.

**Nota MENOR que o crédito** (nota 100, crédito 130)
- Nota: baixar **100** (fecha).
- Entregador: lançar **duas linhas** — **100** `compensado na nota do cliente <NOME>` e
  **30** `saldo a pagar em PIX`. Baixar só a de 100.
- Sobra: **30** devidos a ele, pendente até pagar de verdade.

Por que duas linhas: o "Marcar pago" quita a linha toda; numa linha única de 130 você
registraria 130 de compensação e perderia o crédito de 30.

## Sempre

- **Mesma data** nos dois lados, senão o PagBank não cancela e sobra diferença.
- **Forma PIX com "gaveta" desmarcada** — gaveta é cédula, e aqui não anda cédula.
- Se a nota já teve **pagamento parcial**, use o **saldo** (valor − valor pago).
- **Nunca** "Desconto concedido" na nota: perdoa a dívida, joga 130 em despesa e o
  entregador continua aparecendo como credor.
- **Nunca** marcar "gaveta": inventa entrada e saída de cédula e quebra o fechamento.
