DELETE FROM movimentos_caixa WHERE lancamento_id IN ('93cf4c5d-0d59-4d34-9968-e095a0fdacf2','ade264f4-4ef1-4b63-8ff4-bc53ba9317a5','ca18a537-da8c-4db0-add7-79ae9b5cce8b') AND origem = 'financeiro';
DELETE FROM lancamentos WHERE id IN ('93cf4c5d-0d59-4d34-9968-e095a0fdacf2','ade264f4-4ef1-4b63-8ff4-bc53ba9317a5','ca18a537-da8c-4db0-add7-79ae9b5cce8b');
