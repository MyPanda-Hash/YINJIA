SELECT 单据编号, 行号, 物料编码, 数量, 行未执行数量, 行已执行数量, 行入库状态, 行执行状态
FROM bl_pu_order WHERE 单据编号 IN (N'PO-2026-11-0012', N'YJ-20261012-07')
ORDER BY 单据编号, TRY_CAST(行号 AS int);