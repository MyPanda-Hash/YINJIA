-- 清理:测试账套本轮验证产生的数据(台账 2012 / 出库单 LL-2026-12-0004、LL-2026-12-0005 / 退料单 TL-2026-12-0001)
DELETE FROM dbo.wo_pick_return WHERE 工单号 = N'GD-2026-12-0017'
GO
DELETE r FROM dbo.wo_pick_round r JOIN dbo.wo_pick_doc d ON d.id = r.台账id WHERE d.工单号 = N'GD-2026-12-0017'
GO
DELETE x FROM dbo.wo_pick_line x JOIN dbo.wo_pick_doc d ON d.id = x.单头id WHERE d.工单号 = N'GD-2026-12-0017'
GO
DELETE FROM dbo.wo_pick_doc WHERE 工单号 = N'GD-2026-12-0017'
GO
DELETE l FROM dbo.bl_material_ret l WHERE l.单据编号 LIKE N'TL-2026-12-%'
GO
DELETE FROM dbo.yj_doc_status WHERE panel_code = N'MATERIAL_RET' AND doc_no LIKE N'TL-2026-12-%'
GO
DELETE FROM dbo.bd_material_ret WHERE 单据编号 LIKE N'TL-2026-12-%'
GO
DELETE l FROM dbo.bl_material_out l WHERE l.单据编号 LIKE N'LL-2026-12-%'
GO
DELETE FROM dbo.yj_doc_status WHERE panel_code = N'MATERIAL_OUT' AND doc_no LIKE N'LL-2026-12-%'
GO
DELETE FROM dbo.bd_material_out WHERE 单据编号 LIKE N'LL-2026-12-%'
GO
SELECT (SELECT COUNT(*) FROM dbo.wo_pick_doc WHERE 工单号 = N'GD-2026-12-0017') AS docs,
       (SELECT COUNT(*) FROM dbo.bd_material_out WHERE 单据编号 LIKE N'LL-2026-12-%') AS outs,
       (SELECT COUNT(*) FROM dbo.bd_material_ret WHERE 单据编号 LIKE N'TL-2026-12-%') AS rets,
       (SELECT COUNT(*) FROM dbo.wo_pick_return WHERE 工单号 = N'GD-2026-12-0017') AS ret_rows
