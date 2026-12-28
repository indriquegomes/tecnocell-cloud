// Tutorial da encomenda — uma fonte só. Aparece na tela Estoque → Encomendas, vai dentro
// do prompt do chat do app (a equipe pergunta e a assistente responde) e é o texto que se
// entrega para as vendedoras.
export const TUTORIAL_ENCOMENDAS = `ENCOMENDA — COMO FUNCIONA

1. Cliente pediu uma peça que a loja não tem
Abra o PDV e clique em "Encomenda". Preencha o nome do cliente, o item, a quantidade e o valor de venda. Se o cliente deixou sinal, escolha a forma (PIX, cartão ou dinheiro). O sinal entra no caixa e vira crédito do cliente, que ele pode usar em qualquer compra da loja.

2. Estoquista compra no fornecedor
Tela Compras, bloco ENCOMENDAS ESPECIAIS. Clique em "Comprou" quando a peça já foi pedida ao fornecedor. A encomenda passa para "aguardando chegada".

3. A peça chegou
Quem recebe a peça clica em "Chegou" (o custo é opcional). A partir daí a encomenda fica com o status Chegou e aparece sozinha no aviso do PDV. Quando a peça entra pela nota de entrada, o app marca "Chegou" sozinho, sem ninguém precisar clicar.

4. Avisar o cliente
No PDV aparece a faixa verde "ENCOMENDAS QUE CHEGARAM — avisar o cliente", com o nome do cliente, o item e a data da chegada. Ligue ou mande mensagem para o cliente. O aviso só sai da tela quando a encomenda for marcada como entregue.

5. Cliente veio buscar
Se a venda sair no PDV com o mesmo cliente e o mesmo produto, a encomenda vira "Entregue" sozinha. Se o cliente levou de outro jeito, abra Estoque > Encomendas e clique em "Entregue".

6. A peça não veio do fornecedor
Não cancele no clique. Abra Estoque > Encomendas, clique em "Cancelar" naquela encomenda e faça na ordem:
a) escreva o motivo (exemplo: fornecedor não tinha a peça nesta data);
b) copie a mensagem que aparece na janela e mande para o cliente. Ela já vem com o nome dele, o item e o valor do sinal, e avisa que a próxima data de encomenda não é fixa;
c) marque a caixa "já mandei a mensagem para o cliente";
d) escolha o que ele decidiu: devolver em PIX, deixar como crédito na loja, ou esperar a próxima data.
Se ele escolher esperar, a encomenda continua aberta, nada é cancelado.

7. Devolução do sinal
Sempre por PIX. Nunca em dinheiro da gaveta, para não quebrar o caixa do dia. Ao escolher "devolver em PIX", o app tira o crédito do cliente e abre uma conta a pagar de devolução em PIX, que você paga pelo Financeiro.

8. Depois de um mês
Encomenda entregue ou chegada há mais de 30 dias sai das telas sozinha. Ela vira "arquivada": não aparece mais nas listas, mas o registro fica guardado para consulta. Encomenda com sinal sem destino não é arquivada, fica na tela até alguém resolver o dinheiro.

O QUE CADA STATUS QUER DIZER
Aberta: o cliente pediu e a loja ainda vai comprar.
Comprada (aguardando): já foi pedida ao fornecedor.
Chegou: a peça está na loja e o cliente precisa ser avisado.
Entregue: o cliente levou.
Cancelada: não veio ou o cliente desistiu, com motivo e decisão do sinal registrados.
Arquivada: saiu das telas depois do mês, registro guardado.

PERGUNTAS COMUNS
Por que o aviso do PDV não sai? Porque a encomenda ainda não está como entregue. Marque "Entregue" em Estoque > Encomendas.
A peça chegou e o cliente desistiu? Use Cancelar com motivo. Se a peça já foi comprada, ela fica no estoque da loja e o app registra o motivo.
Cliente quer o sinal de volta? Sim, por PIX. Escolha "devolver em PIX" no cancelamento e pague a conta que o app abrir.
Cliente quer esperar? Escolha "vai esperar" no cancelamento. A encomenda volta a ficar aberta.
Onde vejo todas as encomendas? Estoque > Encomendas, com filtro por status.`
