DELETE FROM movimentos_caixa WHERE lancamento_id IN ('84457e63-4560-41c2-8e53-29e3cf250916','662f611b-70e4-46ec-b736-704b8d0e5b04') AND origem = 'financeiro';
DELETE FROM lancamentos WHERE id IN ('84457e63-4560-41c2-8e53-29e3cf250916','662f611b-70e4-46ec-b736-704b8d0e5b04');
