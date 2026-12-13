SELECT TOP 10 p.pl_no AS 工单号, p.pl_xc AS 行号, p.dm AS 产品, p.pl_sl AS 排产, p.完工状态
FROM dbo.plang p
WHERE ISNULL(p.asp_cancel,'N') <> 'Y' AND ISNULL(p.pl_sl,0) > 0
  AND ISNULL(p.完工状态,N'') <> N'Y'
  AND NOT EXISTS (SELECT 1 FROM dbo.wo_pick_doc d WHERE d.工单号 = p.pl_no AND d.工单行号 = p.pl_xc)
  AND EXISTS (SELECT 1 FROM dbo.bs_asm_bom b WHERE b.产品编码 = p.dm AND b.工序 = N'组装' AND ISNULL(b.asp_cancel,'N') <> 'Y')
ORDER BY p.pl_no DESC, p.pl_xc;
