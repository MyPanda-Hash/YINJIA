SELECT COUNT(*) AS 近期更新行,
       SUM(CASE WHEN 行关闭状态 IS NOT NULL THEN 1 ELSE 0 END) AS 有关闭状态,
       SUM(CASE WHEN 行未执行数量 IS NOT NULL THEN 1 ELSE 0 END) AS 有未执行数量
FROM dbo.bl_pu_order WHERE asp_time2 >= '2026-11-25'
GO
SELECT TOP 8 单据编号, 行号, 行关闭状态, 行入库状态, 行未执行数量, asp_time2
FROM dbo.bl_pu_order WHERE asp_time2 >= '2026-11-25' ORDER BY asp_time2 DESC
GO
SELECT COUNT(*) AS 关闭且有量的行数
FROM dbo.bl_pu_order
WHERE 行关闭状态 = N'1' AND TRY_CAST(行未执行数量 AS FLOAT) > 0
