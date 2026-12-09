SET NOCOUNT ON;
PRINT '--- 预告:本脚本会改的行 ---';
SELECT b.id, b.单据编号, b.行序, b.产品编码, b.子件编码 AS 改前编码, b.子件编码 + N'**TB' AS 改后编码,
       b.计量单位 AS 改前单位, ISNULL(s.计量单位, N'') AS 改后单位, b.子件名称, b.标准用量
FROM dbo.bs_asm_bom b
JOIN dbo.bs_inv s ON s.存货编码 = b.产品编码 + N'**TB' AND ISNULL(s.asp_cancel,'N') <> 'Y'
WHERE b.工序 = N'组装'
  AND ISNULL(b.asp_cancel,'N') <> 'Y'
  AND ISNULL(b.产品编码,N'') <> N''
  AND UPPER(ISNULL(b.子件编码,N'')) = UPPER(b.产品编码);
GO
PRINT '--- 不受影响(存货档案里没有 X**TB)的自引用行 ---';
SELECT b.单据编号, b.产品编码, b.子件编码 FROM dbo.bs_asm_bom b
WHERE b.工序 = N'组装' AND ISNULL(b.asp_cancel,'N') <> 'Y'
  AND ISNULL(b.产品编码,N'') <> N''
  AND UPPER(ISNULL(b.子件编码,N'')) = UPPER(b.产品编码)
  AND NOT EXISTS (SELECT 1 FROM dbo.bs_inv s WHERE s.存货编码 = b.产品编码 + N'**TB' AND ISNULL(s.asp_cancel,'N') <> 'Y');
