DELETE FROM movimentos_caixa WHERE lancamento_id IN ('74925b39-71de-4a0b-907e-c0551d02eb1b','c8e80771-b749-43e0-884f-bcef2c06ed05') AND origem = 'financeiro';
DELETE FROM lancamentos WHERE id IN ('74925b39-71de-4a0b-907e-c0551d02eb1b','c8e80771-b749-43e0-884f-bcef2c06ed05');
