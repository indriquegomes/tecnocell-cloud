-- Volta chegou_em para null nas encomendas preenchidas em 27/12/2026.
update encomendas set chegou_em = null where status = 'aprovada' and chegou_em is not null and created_at < '2026-12-28';
