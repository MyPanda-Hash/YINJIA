SELECT 单据编号, 行号, 物料编码, 数量, 行已执行数量, 行未执行数量, 行关闭状态, 行入库状态
FROM dbo.bl_pu_order
WHERE 单据编号 IN (N'YJ-20261123-06')
ORDER BY TRY_CAST(行号 AS INT)
GO
SELECT 单据编号, COUNT(*) AS 行数
FROM dbo.bl_pu_order
WHERE 单据编号 LIKE N'%1123%'
GROUP BY 单据编号
GO
SELECT TOP 5 单据编号, LEN(单据编号) AS 长度, 行号 FROM dbo.bl_pu_order ORDER BY 单据编号 DESC
