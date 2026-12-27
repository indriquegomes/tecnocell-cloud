UPDATE devolucoes SET tipo_credito = 'credito_conta', reembolsos = '[{"tipo":"credito_conta","valor":199}]'::jsonb WHERE id = '913e3117-5eef-4500-b64d-464c9ee46622';
UPDATE lancamentos SET devolucao_id = NULL WHERE id = '7fc7c08f-360a-479e-8231-176cef90f1fd';
