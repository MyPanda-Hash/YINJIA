SET NOCOUNT ON;
SET NOCOUNT ON;

PRINT '--- A. 组装清单里自引用行(子件编码 = 产品编码)有多少 ---';
SELECT COUNT(DISTINCT d.产品编码) AS 产品数, COUNT(*) AS 行数
FROM dbo.bs_asm_bom d
WHERE d.工序 = N'组装' AND ISNULL(d.asp_cancel,'N') <> 'Y'
  AND UPPER(ISNULL(d.子件编码,N'')) = UPPER(ISNULL(d.产品编码,N''));
GO

PRINT '--- B. 组装清单里 **TB 行有多少 ---';
SELECT COUNT(DISTINCT d.产品编码) AS 产品数, COUNT(*) AS 行数
FROM dbo.bs_asm_bom d
WHERE d.工序 = N'组装' AND ISNULL(d.asp_cancel,'N') <> 'Y'
  AND UPPER(ISNULL(d.子件编码,N'')) LIKE N'%**TB%';
GO

PRINT '--- C. 12 月工单(GD-2026-12-*)逐行的 BOM 情况 ---';
SELECT p.pl_no, p.pl_xc, p.dm,
       (SELECT COUNT(*) FROM dbo.bs_asm_bom d WHERE d.产品编码 = p.dm AND d.工序=N'组装'
          AND ISNULL(d.asp_cancel,'N')<>'Y' AND UPPER(ISNULL(d.子件编码,N'')) LIKE N'%**TB%') AS TB行,
       (SELECT COUNT(*) FROM dbo.bs_asm_bom d WHERE d.产品编码 = p.dm AND d.工序=N'组装'
          AND ISNULL(d.asp_cancel,'N')<>'Y' AND UPPER(ISNULL(d.子件编码,N'')) = UPPER(p.dm)) AS 自引用行,
       (SELECT COUNT(DISTINCT b.单据编号) FROM dbo.bs_mix_bom b WHERE b.产品编号 = p.dm
          AND ISNULL(b.asp_cancel,'N')<>'Y') AS 混料清单张数
FROM dbo.plang p
WHERE p.pl_no LIKE N'GD-2026-12%'
ORDER BY p.pl_no, p.pl_xc;
GO

PRINT '--- D. 混料物料清单总量 ---';
SELECT COUNT(DISTINCT 单据编号) AS 清单张数, COUNT(*) AS 行数 FROM dbo.bs_mix_bom WHERE ISNULL(asp_cancel,'N')<>'Y';
GO

PRINT '--- E. 已开领料单(GD-2026-12-0001) ---';
SELECT 单据编号, 工单号, 工单行号, 领料类型, 单据状态 FROM dbo.wo_pick_doc WHERE 工单号 = N'GD-2026-12-0001';
