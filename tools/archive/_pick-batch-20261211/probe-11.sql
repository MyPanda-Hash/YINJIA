SELECT TOP 6 p.pl_no AS 工单号, p.pl_xc AS 行号, p.dm AS 产品, p.pl_sl AS 排产, b.子件编码 AS 半成品, m.单据编号 AS 混料清单
FROM dbo.plang p
JOIN dbo.bs_asm_bom b ON b.产品编码 = p.dm AND b.工序 = N'组装' AND ISNULL(b.asp_cancel,'N') <> 'Y'
JOIN dbo.bs_mix_bom m ON m.产品编号 = REPLACE(REPLACE(b.子件编码, N'**TB', N''), N'**tb', N'') AND ISNULL(m.asp_cancel,'N') <> 'Y'
WHERE ISNULL(p.asp_cancel,'N') <> 'Y' AND ISNULL(p.pl_sl,0) > 0
  AND NOT EXISTS (SELECT 1 FROM dbo.wo_pick_doc d WHERE d.工单号 = p.pl_no AND d.工单行号 = p.pl_xc)
ORDER BY p.pl_no DESC;
