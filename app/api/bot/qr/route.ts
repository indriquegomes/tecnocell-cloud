// Página do QR do bot de WhatsApp — para quem está na loja abrir no celular e
// escanear, mesmo com o dono fora. O QR muda a cada ~20 s, então print por WhatsApp
// quase nunca dá tempo: esta página mostra sempre o código novo, atualizando sozinha.
//
// O PNG do QR fica num bucket público do Supabase, num caminho com segredo
// (`qr-<loja>-<segredo>.png`): o link inteiro é a senha, sem o segredo a página não
// mostra nada. Publicar HTML direto no bucket não serve — o Supabase entrega como
// texto puro. Rota pública de propósito: quem escaneia é o celular da loja, sem login.
export const dynamic = 'force-dynamic'

const BUCKET = 'bot-qr'

function pagina(loja: string, png: string): string {
  const nome = loja === 'petropolis' ? 'Petrópolis' : 'Teresópolis'
  return `<!doctype html><html lang="pt-BR"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>QR do bot — ${nome}</title>
<body style="margin:0;font-family:system-ui,sans-serif;background:#fff;text-align:center">
<p style="margin:18px 12px 6px;font-size:17px;line-height:1.4">WhatsApp do bot de ${nome}<br>
Abra <b>Aparelhos conectados</b> e toque em <b>Conectar aparelho</b>, depois aponte a câmera para o código.</p>
<img id="qr" width="300" height="300" alt="QR do bot" src="${png}">
<p style="margin:6px 12px 18px;font-size:15px;color:#555">O código troca sozinho a cada poucos segundos. Se der erro, espere a próxima troca e aponte de novo.</p>
<script>var u=${JSON.stringify(png)};setInterval(function(){document.getElementById('qr').src=u+'?t='+Date.now()},3000)</script>
</body></html>`
}

export async function GET(request: Request) {
  const url = new URL(request.url)
  const loja = (url.searchParams.get('loja') || '').replace(/[^a-z]/g, '')
  const segredo = (url.searchParams.get('s') || '').replace(/[^a-f0-9]/g, '')
  if (!loja || segredo.length < 16) {
    return new Response('Link do QR incompleto. Peça o link de novo ao sistema.', {
      status: 400, headers: { 'content-type': 'text/plain; charset=utf-8' },
    })
  }
  const base = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${BUCKET}`
  const png = `${base}/qr-${loja}-${segredo}.png`
  return new Response(pagina(loja, png), {
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
  })
}
