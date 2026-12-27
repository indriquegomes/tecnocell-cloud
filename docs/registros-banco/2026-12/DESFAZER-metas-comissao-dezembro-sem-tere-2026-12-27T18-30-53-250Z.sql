DELETE FROM configuracoes WHERE chave = 'metas_comissao:2026-12';
DELETE FROM configuracoes WHERE chave = 'time_comissao:2026-12';
UPDATE configuracoes SET valor = '{"81791d01-dc4a-485c-bbb8-f2b4cda6731c":["Leticia de Oliveira Amaro","Rodrigo Carvalho de Rezende Junior","Vitória Ranyelle de Paiva Silva"],"e41aa9ea-820d-44d2-a04a-2e4efc8b0946":["Brunna Furtado Gonçalves","Maria Eduarda Kappler da Silva","Mariana Vila Real Castelli","Isabella Beatriz Ferreira de Assumpcao"]}'::jsonb WHERE chave = 'time_comissao';
