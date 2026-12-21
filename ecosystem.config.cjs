// Config do PM2 pro bot de atendimento do WhatsApp.
//
// Hoje roda o bot MÍNIMO (bot-whatsapp/atendimento.mjs): responde só a chave PIX.
// Resposta nova entra em bot-whatsapp/lib/respostas.mjs — não muda nada aqui.
//
// Duas instruções, duas responsabilidades:
//   tecnocell-bot          → o bot (um processo por loja, BOT_WHATSAPP_LOJA)
//   tecnocell-bot-monitor  → vigia: reinicia o bot quando a prova de vida
//                            (heartbeat) fica velha — o caso "processo online e mudo"
//
// autorestart voltou a ser `true` (ficou `false` desde 30/09, quando reinício em
// série corrompia a sessão). Isso era verdade enquanto o bot apagava a credencial
// em queda transitória: cada reinício virava QR e queda nova. Agora ele só limpa a
// credencial no 401 e espaça a reconexão até 30min, então reiniciar é seguro — e
// bot caído é pior que um reinício.
//
// BOT_WHATSAPP_LOJA: petropolis | teresopolis. Duas lojas = dois processos com nome
// diferente (ex.: tecnocell-bot-teresopolis) e pastas de sessão diferentes
// (auth_<loja>). NUNCA duas cópias na mesma pasta: o WhatsApp troca o vínculo e a
// sessão morre — o próprio bot recusa subir nesse caso (arquivo de trava).
module.exports = {
  apps: [
    {
      name: 'tecnocell-bot',
      script: 'bot-whatsapp/atendimento.mjs',
      // Caminho relativo sozinho não basta: no boot o PM2 sobe com o diretório em
      // C:\Windows\system32 e o script vira "C:\Windows\system32\bot-whatsapp\..."
      // (Error: Script not found) — por isso o bot nunca voltava depois de reiniciar.
      cwd: __dirname,
      env: {
        BOT_WHATSAPP_LOJA: 'petropolis',
        // Número que tem que estar logado neste bot (WhatsApp de Petrópolis).
        // Se o QR for escaneado por outro número, o bot grava alerta em vez de
        // atender com a identidade errada.
        BOT_WHATSAPP_NUMERO: '24998266051',
        // PING horário: de hora em hora este bot pergunta "qual o pix?" para o bot de
        // Teresópolis e confere se a resposta volta. Se a sessão do outro sair de
        // sincronia (MessageCounterError), a mensagem não chega e o log grita
        // "PING SEM RESPOSTA" em vez de ficar tudo em silêncio.
        BOT_WHATSAPP_PING: '21977140068',
        BOT_WHATSAPP_PING_TEXTO: 'qual o pix?',
      },
      autorestart: true,
      restart_delay: 5000,
      exp_backoff_restart_delay: 20000,
      max_restarts: 20,
    },
    {
      // Teresópolis: MESMO código, OUTRO número de WhatsApp, OUTRA pasta de sessão
      // (auth_teresopolis) e OUTRO arquivo de trava. É por isso que cada loja tem
      // seu processo: o PIX do dia, o abatimento e a dívida são sempre da loja do
      // número logado.
      name: 'tecnocell-bot-teresopolis',
      script: 'bot-whatsapp/atendimento.mjs',
      cwd: __dirname,
      env: {
        BOT_WHATSAPP_LOJA: 'teresopolis',
        // Número que tem que estar logado neste bot (WhatsApp de Teresópolis).
        // Se o QR for escaneado por outro número, o bot grava alerta em vez de
        // atender com a identidade errada.
        BOT_WHATSAPP_NUMERO: '21977140068',
      },
      autorestart: true,
      restart_delay: 5000,
      exp_backoff_restart_delay: 20000,
      max_restarts: 20,
    },
    {
      name: 'tecnocell-bot-monitor',
      script: 'bot-whatsapp/monitor.mjs',
      cwd: __dirname,
      autorestart: true,
      exp_backoff_restart_delay: 60000,
    },
  ],
}
