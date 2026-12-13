-- 清理:正式账套本轮验证产生的数据(混料台账 2011/2012 + 其出库单 LL-2026-12-0001..0004)
DELETE r FROM dbo.wo_pick_round r JOIN dbo.wo_pick_doc d ON d.id = r.台账id WHERE d.工单号 IN (N'GD-2026-09-0135', N'GD-2026-09-0060')
GO
DELETE x FROM dbo.wo_pick_line x JOIN dbo.wo_pick_doc d ON d.id = x.单头id WHERE d.工单号 IN (N'GD-2026-09-0135', N'GD-2026-09-0060')
GO
DELETE FROM dbo.wo_pick_doc WHERE 工单号 IN (N'GD-2026-09-0135', N'GD-2026-09-0060')
GO
DELETE l FROM dbo.bl_material_out l WHERE l.单据编号 LIKE N'LL-2026-12-%'
GO
DELETE FROM dbo.yj_doc_status WHERE panel_code = N'MATERIAL_OUT' AND doc_no LIKE N'LL-2026-12-%'
GO
DELETE FROM dbo.bd_material_out WHERE 单据编号 LIKE N'LL-2026-12-%'
GO
DELETE FROM dbo.wo_pick_return WHERE 工单号 IN (N'GD-2026-09-0135', N'GD-2026-09-0060')
GO
SELECT (SELECT COUNT(*) FROM dbo.wo_pick_doc WHERE 工单号 IN (N'GD-2026-09-0135', N'GD-2026-09-0060')) AS docs,
       (SELECT COUNT(*) FROM dbo.bd_material_out WHERE 单据编号 LIKE N'LL-2026-12-%') AS outs,
       (SELECT COUNT(*) FROM dbo.wo_pick_round) AS rounds_after,
       (SELECT COUNT(*) FROM dbo.wo_pick_doc) AS docs_total
