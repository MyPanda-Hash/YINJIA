SET NOCOUNT ON;

PRINT '=== 1. 工单行 plang (GD-2026-12-0001) ===';
SELECT pl_no, pl_xc, dm, mc, gg, jldw, pl_sl, BomId, ll_no, llxz
FROM dbo.plang WHERE pl_no = N'GD-2026-12-0001' ORDER BY pl_xc;

PRINT '=== 2. 该工单产品清单(组装) ===';
SELECT b.单据编号, b.产品编码, b.工序, b.版本号, b.默认BOM, b.状态, b.asp_cancel
FROM dbo.bs_asm_bom b
WHERE b.产品编码 IN (SELECT dm FROM dbo.plang WHERE pl_no = N'GD-2026-12-0001')
GROUP BY b.单据编号, b.产品编码, b.工序, b.版本号, b.默认BOM, b.状态, b.asp_cancel
ORDER BY b.单据编号 DESC;

PRINT '=== 3. 组装清单明细(只看工序=组装) ===';
SELECT d.单据编号, d.行序, d.子件编码, d.子件名称, d.计量单位, d.标准用量,
       CASE WHEN UPPER(ISNULL(d.子件编码,N'')) LIKE N'%**TB%' THEN N'Y' ELSE N'' END AS 是半成品
FROM dbo.bs_asm_bom d
WHERE d.产品编码 IN (SELECT dm FROM dbo.plang WHERE pl_no = N'GD-2026-12-0001')
  AND d.工序 = N'组装' AND ISNULL(d.asp_cancel,'N') <> 'Y'
ORDER BY d.单据编号 DESC, ISNULL(d.行序,999), d.id;

PRINT '=== 4. bs_mix_bom 里该产品 / 半成品的清单 ===';
SELECT b.单据编号, b.产品编号, b.烧结类型, b.版本号, b.状态, b.asp_cancel, COUNT(*) AS 行数
FROM dbo.bs_mix_bom b
WHERE b.产品编号 IN (SELECT dm FROM dbo.plang WHERE pl_no = N'GD-2026-12-0001')
   OR b.产品编号 IN (SELECT REPLACE(d.子件编码, N'**TB', N'') FROM dbo.bs_asm_bom d
                     WHERE d.产品编码 IN (SELECT dm FROM dbo.plang WHERE pl_no = N'GD-2026-12-0001')
                       AND UPPER(ISNULL(d.子件编码,N'')) LIKE N'%**TB%')
GROUP BY b.单据编号, b.产品编号, b.烧结类型, b.版本号, b.状态, b.asp_cancel;

PRINT '=== 5. wo_bom 临时工单用料 ===';
SELECT COUNT(*) AS 行数 FROM dbo.wo_bom WHERE 工单号 = N'GD-2026-12-0001';
