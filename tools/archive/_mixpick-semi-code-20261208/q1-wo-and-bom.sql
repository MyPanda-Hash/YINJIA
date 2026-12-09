SET NOCOUNT ON;

PRINT '=== 1. 工单行 plang 顶部 (GD-2026-12-0001) ===';
SELECT TOP 10 * FROM dbo.plang WHERE 工单号 = N'GD-2026-12-0001';

PRINT '=== 2. plang 列名 ===';
SELECT c.name FROM sys.columns c WHERE c.object_id = OBJECT_ID('dbo.plang') ORDER BY c.column_id;

PRINT '=== 3. 该工单产品的组装物料清单表头 ===';
SELECT b.单据编号, b.产品编码, b.工序, b.版本号, b.默认BOM, b.状态, b.asp_cancel
FROM dbo.bs_asm_bom b
WHERE b.产品编码 IN (SELECT dm FROM dbo.plang WHERE 工单号 = N'GD-2026-12-0001')
GROUP BY b.单据编号, b.产品编码, b.工序, b.版本号, b.默认BOM, b.状态, b.asp_cancel
ORDER BY b.单据编号 DESC;

PRINT '=== 4. 组装清单明细(含半成品判定) ===';
SELECT d.单据编号, d.行序, d.子件编码, d.子件名称, d.计量单位, d.标准用量,
       CASE WHEN UPPER(ISNULL(d.子件编码,N'')) LIKE N'%**TB%' THEN N'Y' ELSE N'' END AS 是半成品
FROM dbo.bs_asm_bom d
WHERE d.单据编号 IN (SELECT b.单据编号 FROM dbo.bs_asm_bom b
                     WHERE b.产品编码 IN (SELECT dm FROM dbo.plang WHERE 工单号 = N'GD-2026-12-0001'))
  AND ISNULL(d.asp_cancel,'N') <> 'Y'
ORDER BY d.单据编号 DESC, ISNULL(d.行序,999), d.id;

PRINT '=== 5. 该工单产品在 bs_mix_bom 里的清单 ===';
SELECT b.单据编号, b.产品编号, b.烧结类型, b.版本号, b.状态, b.asp_cancel
FROM dbo.bs_mix_bom b
WHERE b.产品编号 IN (SELECT dm FROM dbo.plang WHERE 工单号 = N'GD-2026-12-0001')
GROUP BY b.单据编号, b.产品编号, b.烧结类型, b.版本号, b.状态, b.asp_cancel;

PRINT '=== 6. bs_mix_bom 行数 / 该产品全部清单(不过滤) ===';
SELECT b.单据编号, b.产品编号, COUNT(*) AS 行数
FROM dbo.bs_mix_bom b
WHERE b.产品编号 IN (SELECT dm FROM dbo.plang WHERE 工单号 = N'GD-2026-12-0001')
GROUP BY b.单据编号, b.产品编号;

PRINT '=== 7. wo_bom 临时工单用料 ===';
SELECT COUNT(*) AS 行数 FROM dbo.wo_bom WHERE 工单号 = N'GD-2026-12-0001';
