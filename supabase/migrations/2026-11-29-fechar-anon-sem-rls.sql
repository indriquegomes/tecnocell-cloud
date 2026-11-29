-- Fecha o acesso anônimo em 4 tabelas que ficaram sem RLS.
--
-- ACHADO (29/11/2026): `encomendas`, `feriados`, `pessoa_chaves_pix` e `pix_aliases`
-- estavam com RLS DESLIGADO e com GRANT ALL para o papel `anon`. A chave `anon` é
-- pública — vai no JavaScript entregue ao navegador — então qualquer pessoa podia
-- LER, INSERIR, ALTERAR e APAGAR nessas tabelas sem estar logada. `pessoa_chaves_pix`
-- guarda chave Pix de pessoa: exposição direta de dado financeiro de cliente.
--
-- Correção mínima: revogar tudo do `anon` nessas 4. O papel `authenticated` foi
-- mantido como estava de propósito — as telas do painel leem essas tabelas com a
-- sessão do usuário, e o `service_role` (usado pelas rotas e robôs) não é afetado
-- por grant nem por RLS.
--
-- O que esta migration NÃO faz, e fica pendente de decisão: ligar RLS nessas 4 com
-- policy para `authenticated`. Hoje qualquer usuário logado ainda alcança as tabelas
-- inteiras via PostgREST (sem filtro por loja/cargo). Ligar RLS sem policy derrubaria
-- as telas de Encomendas, Compras, Feriados (RH), PDV/operação e `lib/pix-do-dia.ts`,
-- por isso não vai junto.
--
-- Reversão:
--   grant all on table public.encomendas, public.feriados,
--     public.pessoa_chaves_pix, public.pix_aliases to anon;

revoke all on table public.encomendas from anon;
revoke all on table public.feriados from anon;
revoke all on table public.pessoa_chaves_pix from anon;
revoke all on table public.pix_aliases from anon;
