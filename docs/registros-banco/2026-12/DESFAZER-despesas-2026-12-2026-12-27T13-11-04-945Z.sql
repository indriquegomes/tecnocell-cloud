DELETE FROM movimentos_caixa WHERE lancamento_id IN ('d8a8a165-ced8-46b8-8cf4-6f008ce940d1','2ad10b26-46b6-4582-b4b1-1db029ca5d5a','10e40a38-8a8a-4974-b196-5918cde5cdf4') AND origem = 'financeiro';
DELETE FROM lancamentos WHERE id IN ('d8a8a165-ced8-46b8-8cf4-6f008ce940d1','2ad10b26-46b6-4582-b4b1-1db029ca5d5a','10e40a38-8a8a-4974-b196-5918cde5cdf4');
