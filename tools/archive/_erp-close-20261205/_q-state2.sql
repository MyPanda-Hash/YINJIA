SELECT TOP 20 单据编号, 行号, 物料编码, 数量, 行已执行数量, 行未执行数量, 行关闭状态, 行入库状态
FROM dbo.bl_pu_order WHERE 单据编号 LIKE N'%20261123-06%'
ORDER BY TRY_CAST(行号 AS INT)
GO
SELECT COUNT(*) AS 命中行数, COUNT(DISTINCT 单据编号) AS 单据数
FROM dbo.bl_pu_order WHERE 单据编号 LIKE N'%20261123%'
GO
SELECT TOP 30 单据编号, 行号, 物料编码, 数量, 行未执行数量, 行关闭状态, 行入库状态
FROM dbo.bl_pu_order
WHERE 行关闭状态 = N'1' AND TRY_CAST(行未执行数量 AS FLOAT) > 0
ORDER BY 单据编号, TRY_CAST(行号 AS INT)
GO
SELECT
  SUM(CASE WHEN 行关闭状态 IS NULL THEN 1 ELSE 0 END) AS 关闭状态空行,
  MIN(asp_time1) AS 最早写入, MAX(asp_time1) AS 最近写入
FROM dbo.bl_pu_order
GO
SELECT TOP 5 单据编号, 行号, 行关闭状态, asp_time1, asp_user1
FROM dbo.bl_pu_order
WHERE 行关闭状态 = N'1'
ORDER BY asp_time1 DESC
