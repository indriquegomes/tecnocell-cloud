-- Liga RLS nas 4 tabelas que estavam abertas.
--
-- HISTÓRICO (29/11/2026): `encomendas`, `feriados`, `pessoa_chaves_pix` e `pix_aliases`
-- estavam sem RLS E com GRANT ALL para o papel `anon` (chave pública, que vai no
-- JavaScript do navegador). Qualquer pessoa, sem login, podia ler e escrever ali —
-- inclusive chave Pix de cliente. A primeira correção revogou o acesso do `anon`
-- (migration 2026-11-29-fechar-anon-sem-rls.sql), mas o RLS continuou desligado:
-- usuário LOGADO seguia alcançando as tabelas inteiras, sem filtro de loja.
--
-- POR QUE ISTO NÃO QUEBRA NADA (conferido arquivo por arquivo antes de ligar):
--   app/painel/compras/page.tsx ............... createServiceClient
--   app/painel/encomendas/actions.ts ......... createServiceClient
--   app/painel/estoque/encomendas/page.tsx ... createServiceClient
--   app/painel/pdv/operacao/page.tsx ......... createServiceClient
--   app/painel/rh/feriados/page.tsx .......... createServiceClient
--   lib/pix-do-dia.ts / lib/feriados.ts / lib/faltas.ts ... createServiceClient
--   app/api/telegram/comprovante .............. sb() = service role
-- O `service_role` IGNORA RLS, então essas telas e robôs continuam lendo e gravando
-- igual. Quem passa a ser barrado é `anon` e `authenticated` — que não têm policy
-- nenhuma aqui de propósito: tabela sem policy e com RLS ligado = acesso negado.
--
-- QUANDO CRIAR POLICY: no dia em que alguma tela passar a ler essas tabelas com a
-- sessão do usuário (createClient) em vez de service client. Aí a policy precisa
-- filtrar por loja — é essa a proteção que falta hoje entre uma loja e outra.
--
-- Reversão: alter table public.<tabela> disable row level security;

alter table public.encomendas       enable row level security;
alter table public.feriados         enable row level security;
alter table public.pessoa_chaves_pix enable row level security;
alter table public.pix_aliases      enable row level security;
