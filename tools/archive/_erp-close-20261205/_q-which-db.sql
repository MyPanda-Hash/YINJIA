SELECT N'bd_pu_order' AS t, 单据编号, 单据日期, 供应商 FROM dbo.bd_pu_order WHERE 单据编号 LIKE N'%20261123%'
GO
SELECT N'把款单据' AS t, COUNT(*) AS n FROM dbo.bl_purchase_in WHERE 单据编号 = N'PI-2026-12-0057'
GO
SELECT TOP 3 单据编号, 采购订单号 FROM dbo.bl_purchase_in ORDER BY id DESC
GO
SELECT COUNT(*) AS 有更新时间的行, SUM(CASE WHEN 行关闭状态 IS NOT NULL THEN 1 ELSE 0 END) AS 其中有关闭状态
FROM dbo.bl_pu_order WHERE asp_time2 >= '2026-11-25'
GO
SELECT TOP 8 单据编号, 行号, 行关闭状态, 行入库状态, 行未执行数量, asp_time2
FROM dbo.bl_pu_order WHERE asp_time2 >= '2026-11-25' ORDER BY asp_time2 DESC
