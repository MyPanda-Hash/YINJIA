SELECT TOP 5 p.pl_no AS 工单号, p.pl_xc AS 行号, p.dm AS 产品, p.pl_sl AS 排产
FROM dbo.plang p
WHERE ISNULL(p.asp_cancel,'N') <> 'Y' AND ISNULL(p.pl_sl,0) > 0
  AND EXISTS (SELECT 1 FROM dbo.bs_asm_bom b WHERE b.产品编码 = p.dm AND b.工序 = N'组装' AND b.子件编码 LIKE N'%**TB%' AND ISNULL(b.asp_cancel,'N') <> 'Y')
  AND NOT EXISTS (SELECT 1 FROM dbo.wo_pick_doc d WHERE d.工单号 = p.pl_no AND d.工单行号 = p.pl_xc)
ORDER BY p.pl_no DESC;
SELECT COUNT(*) AS mixbom FROM dbo.bs_mix_bom WHERE ISNULL(asp_cancel,'N') <> 'Y';
SELECT TOP 3 单据编号, 产品编号 FROM dbo.bs_mix_bom WHERE ISNULL(asp_cancel,'N') <> 'Y';
