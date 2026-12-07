SET NOCOUNT ON;
PRINT N'== E) 采购订单(含供应商副本)面板里「备注」字段总数(任何 place) ==';
SELECT panel_code, COUNT(*) AS 行数, MIN(place) AS place, MIN(CAST(hidden AS int)) AS hidden, MIN(CAST(visible AS int)) AS visible
FROM yj_field
WHERE panel_code IN (N'PU_ORDER', N'SUPPLIER_PU_ORDER') AND col_name = N'备注'
GROUP BY panel_code;

PRINT N'== F) 物理列 备注 存在吗(两表) ==';
SELECT 'bd_pu_order' AS 表, CASE WHEN COL_LENGTH('dbo.bd_pu_order', N'备注') IS NULL THEN '缺列' ELSE '有列' END AS 状态
UNION ALL
SELECT 'bl_pu_order', CASE WHEN COL_LENGTH('dbo.bl_pu_order', N'备注') IS NULL THEN '缺列' ELSE '有列' END;

PRINT N'== G) 有行备注的单:最近 10 张(单号 / 行号 / 备注) ==';
SELECT TOP 10 单据编号, 行号, 物料编码, LEFT(备注, 80) AS 行备注
FROM bl_pu_order
WHERE ISNULL(asp_cancel, N'N') <> N'Y' AND NULLIF(LTRIM(RTRIM(ISNULL(备注, N''))), N'') IS NOT NULL
ORDER BY 单据编号 DESC, id DESC;

PRINT N'== H) 这些单有没有打过无金额(送货单) ==';
SELECT h.采购订单号, h.单据编号 AS 打印单号, h.打印版式, CONVERT(varchar(19), h.打印时间, 120) AS 打印时间
FROM bd_pu_print h
WHERE ISNULL(h.asp_cancel, N'N') <> N'Y' AND h.采购订单号 IN (N'YJ-20261119-01', N'YJ-20261116-01')
ORDER BY h.id DESC;
