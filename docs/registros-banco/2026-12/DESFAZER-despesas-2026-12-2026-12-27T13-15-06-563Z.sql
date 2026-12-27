DELETE FROM movimentos_caixa WHERE lancamento_id IN ('9f290944-4a5a-4fa1-bf32-6a9fa350ac1c','369a97f9-7282-4f9b-9e2f-395ca74f5abf') AND origem = 'financeiro';
DELETE FROM lancamentos WHERE id IN ('9f290944-4a5a-4fa1-bf32-6a9fa350ac1c','369a97f9-7282-4f9b-9e2f-395ca74f5abf');
