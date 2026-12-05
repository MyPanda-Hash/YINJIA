/* 采购订单行「关闭状态」在 MES 侧的落地情况(只读) —— 每段用 GO 分隔,避免 PRINT 吞掉后续语句 */
SELECT c.column_id AS id, c.name AS 列名, t.name AS 类型
FROM sys.columns c JOIN sys.types t ON t.user_type_id = c.user_type_id
WHERE c.object_id = OBJECT_ID(N'dbo.bl_pu_order')
  AND c.name IN (N'行关闭状态', N'行入库状态', N'行执行状态', N'行已执行数量', N'行未执行数量', N'行号', N'退货数量')
ORDER BY c.column_id
GO
SELECT COUNT(*) AS 总行数,
       SUM(CASE WHEN 行关闭状态 IS NULL OR LTRIM(RTRIM(行关闭状态)) = N'' THEN 1 ELSE 0 END) AS 关闭状态_空,
       SUM(CASE WHEN 行关闭状态 IS NOT NULL AND LTRIM(RTRIM(行关闭状态)) <> N'' THEN 1 ELSE 0 END) AS 关闭状态_有值,
       SUM(CASE WHEN 行入库状态 IS NULL OR LTRIM(RTRIM(行入库状态)) = N'' THEN 1 ELSE 0 END) AS 入库状态_空,
       SUM(CASE WHEN 行入库状态 IS NOT NULL AND LTRIM(RTRIM(行入库状态)) <> N'' THEN 1 ELSE 0 END) AS 入库状态_有值
FROM dbo.bl_pu_order
GO
SELECT N'行关闭状态' AS 列, ISNULL(行关闭状态, N'(NULL)') AS 值, COUNT(*) AS 行数
FROM dbo.bl_pu_order GROUP BY 行关闭状态
GO
SELECT N'行入库状态' AS 列, ISNULL(行入库状态, N'(NULL)') AS 值, COUNT(*) AS 行数
FROM dbo.bl_pu_order GROUP BY 行入库状态
GO
SELECT 行号, 物料编码, 数量, 行已执行数量, 行未执行数量, 行关闭状态, 行入库状态
FROM dbo.bl_pu_order WHERE 单据编号 = N'YJ-20261123-06'
ORDER BY TRY_CAST(行号 AS INT)
GO
SELECT COUNT(*) AS 未执行大于0但已关闭或状态AZ的行数
FROM dbo.bl_pu_order
WHERE TRY_CAST(行未执行数量 AS FLOAT) > 0
  AND (行关闭状态 = N'1' OR 行入库状态 IN (N'A', N'Z'))
GO
SELECT id, panel_code, label, col_name, data_type, visible, hidden, seq
FROM dbo.yj_field
WHERE panel_code = N'PURCHASE_ORDER'
  AND label IN (N'行关闭状态', N'行入库状态', N'行执行状态', N'行未执行数量', N'行已执行数量')
ORDER BY seq
