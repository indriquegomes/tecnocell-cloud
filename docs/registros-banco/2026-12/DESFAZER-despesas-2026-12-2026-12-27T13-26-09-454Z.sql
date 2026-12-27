DELETE FROM movimentos_caixa WHERE lancamento_id IN ('31f08826-cc4f-4b9b-b5a7-e238d4f2d91d','f4d3a357-e458-489e-a26e-10b600126747') AND origem = 'financeiro';
DELETE FROM lancamentos WHERE id IN ('31f08826-cc4f-4b9b-b5a7-e238d4f2d91d','f4d3a357-e458-489e-a26e-10b600126747');
