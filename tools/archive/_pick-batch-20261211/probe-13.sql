SELECT 单据编号, 工单行号, 业务类型, 领料类型, 创建时间 FROM dbo.bd_material_out WHERE 加工单号 = N'GD-2026-09-0135' ORDER BY 单据编号;
SELECT 单据编号, 材料编码, 数量, 仓库, 批号 FROM dbo.bl_material_out WHERE 单据编号 IN (SELECT 单据编号 FROM dbo.bd_material_out WHERE 加工单号 = N'GD-2026-09-0135') ORDER BY 单据编号;
