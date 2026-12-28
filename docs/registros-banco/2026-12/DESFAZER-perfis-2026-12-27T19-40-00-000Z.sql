-- Desfaz os ajustes de cadastro de 27/12 (loja/vinculo/demissao).
update perfis set vinculo = null, pdv_loja_id = null, data_demissao = null where id = '95fbdc58-9340-4ae2-99f6-d7587aee15e0';
update perfis set vinculo = null, pdv_loja_id = null, data_demissao = null where id = 'fa7ddd83-815c-46c3-924f-d5f02787482b';
update perfis set vinculo = 'estagio', pdv_loja_id = 'e41aa9ea-820d-44d2-a04a-2e4efc8b0946', data_demissao = '2026-12-10' where id = 'b888d1e5-c735-4b3f-ba90-151e2ea9e7c9';
