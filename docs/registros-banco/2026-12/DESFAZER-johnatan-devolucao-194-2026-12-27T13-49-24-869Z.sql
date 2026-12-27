UPDATE devolucoes SET tipo_credito = 'credito_conta', reembolsos = '[{"tipo":"credito_conta","valor":194}]'::jsonb WHERE id = '3bcf149c-9953-4251-b61f-935e39079b03';
UPDATE lancamentos SET devolucao_id = NULL WHERE id = '28dd5abf-8327-4785-a55a-b32abe09c365';
