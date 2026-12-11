SELECT (SELECT COUNT(*) FROM dbo.wo_pick_doc) AS docs, (SELECT COUNT(*) FROM dbo.wo_pick_round) AS rounds, (SELECT COUNT(*) FROM dbo.bd_material_out WHERE 单据编号 LIKE N'LL-2026-12-%') AS outs;
