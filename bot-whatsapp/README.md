# Bot de atendimento WhatsApp

Dois bots moram aqui. **O que está no ar é o mínimo**: `atendimento.mjs` — responde
só a chave PIX. O bot completo de preço/estoque (`run.mjs` + `sessao.mjs` + `lib/`)
continua no repositório, desligado.

## `atendimento.mjs` — bot mínimo (o que roda agora)

Responde por assunto, e cada assunto é uma regra em **`lib/respostas.mjs`**.
Hoje existe uma regra só: **PIX** (chave lida de `contas.chave_pix` da conta
bancária daquela loja, cache de 10 min). **Qualquer outro assunto: silêncio** —
quem responde é a equipe, na mão.

### Como acrescentar uma resposta nova

1. Abrir `lib/respostas.mjs` e acrescentar um item no fim de `REGRAS`:

```js
{
  nome: 'horario',                                  // nome curto: é o que sai no log
  casa: (t) => /(horario|que horas|abre|funciona)/.test(t), // t já vem normalizado
  resposta: async () => '⏰ Seg a Sex 08h-19h, sábado 08h-17h.',
}
```

2. Rodar o teste: `node --test bot-whatsapp/lib/respostas.test.mjs`
3. `pm2 restart tecnocell-bot` — o processo lê a lista na hora de subir.

Regras da casa: a primeira regra que casar responde; `resposta` pode devolver
`null` (aí o bot cala em vez de mandar informação errada); `casa` tem que ser
barato e determinístico — quem decide se a mensagem é do assunto é a regra, não
IA. Grupo nunca é respondido, isso é tratado antes de chegar nas regras.

Outros comportamentos que já existem e não mudam:

- Se o **dono responder na mão** na mesma conversa, o bot sai dela por **1 hora**.
- Sem chave cadastrada na conta da loja, ele **cala** (melhor que mandar errado).
- Cada mensagem recebida deixa uma linha de prova de vida no log, sem o texto:
  `recebi de <número> — assunto: pix|nenhum`.

### Trocar a chave PIX / "PIX do dia" (quantas vezes quiser, uma por loja)

**Jeito principal — menu do app:** Financeiro → Contas → cartão **"PIX do dia"**.
Tem um seletor por loja com as contas daquela loja que têm chave e as chaves de
fornecedor cadastradas (ex.: H2O). Escolhe, salva, e o bot de **cada** loja passa a
mandar aquela chave. A tela mostra qual está valendo e quem trocou, quando.
Escolher "conta da loja (padrão)" apaga a escolha e volta ao comportamento antigo.

Vale em até **10 segundos** (cache do bot). Quer na hora? `pm2 restart tecnocell-bot`
(ou `tecnocell-bot-teresopolis`).

Só uma pessoa troca o PIX do dia, e quem for trocar recarrega a tela antes: é uma
escolha só por loja, não uma por login. Quem salvar por último manda. A tela manda
junto a versão que estava vendo — se outra pessoa trocou enquanto ela estava aberta,
o salvar é **recusado** com o recado de quem trocou, quando e para qual chave.

A escolha fica em `configuracoes`, chave `pix_do_dia:<loja_id>` — sem migration.
A chave em si é lida do cadastro na hora de responder, então corrigir a chave da
conta/fornecedor vale sem reescolher o destino.

**Jeito alternativo — a conta da loja:** App → Financeiro → Contas → editar a conta
→ campo **PIX** (e **Titular**) → salvar. É o que o bot usa quando não há "PIX do
dia" escolhido.

Regras que evitam cliente pagando no lugar errado:

- **Uma conta por loja com chave.** Sem "PIX do dia", se duas contas tiverem chave o
  bot usa a primeira em ordem alfabética (ignorando nome com "ARQUIVADA") e avisa no
  log: `2 contas de Petrópolis têm chave PIX (...)`. Conta desativada perde para a
  ativa; se só houver desativada, ele usa e avisa.
- **Chave em branco = bot calado no PIX.** Ele prefere o silêncio a mandar chave
  errada. Escolha de "PIX do dia" que não resolve mais (conta/chave apagada) cai na
  conta da loja, com aviso no log.
- Cada troca aparece no log: `PIX do dia de <Loja>: <chave> (<rótulo>)`.
- Precisa de permissão de **Financeiro** para editar.

**Consequência de apontar para fornecedor:** o dinheiro não entra na conta da loja.
A dívida só é abatida no **fechamento do caixa**, lendo o comprovante que chega no
grupo do Telegram da loja. Sem comprovante no grupo, não abate nada e o PIX vira
falta no caixa da loja.

### Por que ele não apaga mais a sessão (a correção das quedas)

O bot anterior tratava recusa do servidor como "credencial morta" e apagava a
pasta de sessão nos códigos 405, 409, 412, 440 e 500. Só o **401** significa
"o WhatsApp encerrou o vínculo"; os outros são recusas transitórias
(440 = outra conexão com o mesmo vínculo entrou, 405 = handshake recusado,
500 = falha de stream). Apagar nesses casos é o que deixava o número sem sessão
e o bot mudo pedindo QR para sempre.

Hoje:

- **Só o 401** limpa a credencial (e grava aviso em `data/ALERTA-<loja>.txt`).
- 440 espera **1 min** e sobe dobrando até 30 min; os outros códigos começam em
  **15 s**. Sempre com a MESMA credencial.
- Existe **uma trava de instância** (`data/bot-<loja>.lock`, com PID): se aparecer
  uma segunda cópia na mesma pasta de sessão, ela **recusa subir** em vez de
  derrubar a primeira. Dois bots na mesma credencial foi a causa do `Bad MAC` e
  da tempestade de 440 em novembro.
- O conferidor de websocket é **um** por processo (antes nascia um novo a cada
  reconexão e cada um podia abrir outra sessão).
- `pm2` religa o processo com espera crescente, e o vigia (`monitor.mjs`) reinicia
  quando a prova de vida (`data/heartbeat.txt`) passa de 20 min — o caso
  "processo online e mudo".

Diagnóstico em um comando: `node bot-whatsapp/status.mjs` (só lê).

## Conectar o bot (o QR)

```
pm2 restart tecnocell-bot
```

O pareamento dura ~2,5 min e o QR **troca a cada ~20 segundos**. O bot grava sempre
o QR novo em `bot-whatsapp/data/qr_<loja>.png` e reescreve a página
`bot-whatsapp/data/QR-bot-<loja>.html`, que troca a imagem sozinha a cada 3 s:

```
Abra: C:\Users\usuario\tecnocell-cloud\bot-whatsapp\data\QR-bot-petropolis.html
```

Escaneie com: **WhatsApp da loja → Aparelhos conectados → Conectar um aparelho**.
Feito isso a sessão fica salva em `bot-whatsapp/data/auth_<loja>/` e o QR não
aparece mais. O log mostra `conectado como <Loja>`.

Trocar de número / sessão perdida de propósito:

```
pm2 stop tecnocell-bot
node bot-whatsapp/atendimento.mjs --parear    # limpa a credencial e gera QR novo
pm2 start ecosystem.config.cjs && pm2 save
```

**Nunca** rode um bot de teste na mesma pasta `auth_<loja>` do bot do PM2: dois
vínculos na mesma credencial = WhatsApp troca o vínculo, a sessão morre e precisa
de QR. Foi para isso que a trava de instância e o `--parear` existem.

Teste depois de conectar: mande do seu celular, para o número da loja,
`qual o pix?` — tem que vir a chave. Depois `quanto custa a tela do g20?` — tem
que ficar em **silêncio** (é o bot mínimo: só PIX).

## `run.mjs` — bot completo (desligado)

Preço e disponibilidade com IA, pedido com alerta no grupo, entrega, endereço,
horário, encomenda, pausa quando o dono responde. Continua no repositório e
testado (`node --test bot-whatsapp/lib/*.test.mjs`). Para voltar, troque o
`script` do primeiro app no `ecosystem.config.cjs`.

Pendências conhecidas desse bot, se resolver ligá-lo: `lib/info.mjs` tem endereço,
horário e o link da vendedora de **Petrópolis** escritos no código (ligar
Teresópolis por ali responde o lugar errado); `lib/produtos.mjs` procura a chave
PIX numa conta chamada `PIX`, que hoje está arquivada e vazia; `entregue N` marca
entrega em `vendas.entregue_em` sem conferir quem mandou a mensagem; e ele ainda
apaga a credencial nos códigos transitórios (mesmo defeito corrigido aqui).

## Rodando pelo PM2 (é assim que fica no PC da loja)

```
pm2 start ecosystem.config.cjs      # sobe bot + vigia
pm2 restart tecnocell-bot           # depois de mexer no código
pm2 flush                           # limpa o log (o arquivo não encolhe sozinho)
pm2 logs tecnocell-bot --lines 50   # acompanhar
pm2 save                            # SEMPRE depois de mudar a lista de processos
```

`pm2 save` grava o `dump.pm2`. O arranque do Windows usa **um** arquivo só
(`TecnoCell-Bot.bat` na pasta Startup, que roda `pm2 start ecosystem.config.cjs`
e `pm2 save`). Não existe mais `pm2 resurrect` no arranque: ele restaurava dump
velho e voltava o bot antigo na mesma pasta de sessão — dois bots, `Bad MAC`,
bot mudo (aconteceu em 25/11/2026).

O bot recusa subir duas vezes na mesma pasta de sessão, mas isso é rede de
segurança, não licença: continue mantendo **um** processo por loja no PM2.

## Onde fica o log e dados sensíveis

O log fica no PM2 (`C:\Users\usuario\.pm2\logs\tecnocell-bot-out.log` e
`-error.log`), com rotação do módulo `pm2-logrotate` (10 MB por arquivo, 5
arquivos, compactado) — antes o arquivo chegou a 725 MB porque cada QR virava
dezenas de linhas de desenho em caracteres.

`bot-whatsapp/data/bot-whatsapp.db` (SQLite, fora do git) é o log de conversas do
bot ANTIGO. Telefone gravado truncado (só os 4 últimos dígitos) — nunca o número
completo. Essa garantia vale só pra esse log SQLite.

A pasta `bot-whatsapp/data/auth_<loja>/` (sessão do Baileys) é diferente: grava um
arquivo por contato nomeado com o JID completo — na prática, é uma lista completa
dos números de clientes que já mandaram mensagem. Não tem como evitar, o Baileys
precisa disso pra funcionar. Já está no `.gitignore`, mas **não pode ir pra backup
sincronizado** (OneDrive, Google Drive, etc.) sem criptografia — é dado sensível
de cliente.
