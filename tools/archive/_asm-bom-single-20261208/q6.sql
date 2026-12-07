SELECT b.产品编码, ISNULL(b.工序,N'组装') AS 工序, b.单据编号, ISNULL(b.版本号,N'') AS 版本号,
       s.cancel_by AS 作废人, CONVERT(nvarchar(19), s.cancel_at, 120) AS 作废时间, COUNT(*) AS 行数
FROM bs_asm_bom b
JOIN yj_doc_status s ON s.panel_code='ASM_BOM' AND s.doc_no=b.单据编号 AND s.canceled='Y'
WHERE ISNULL(b.asp_cancel,'N')<>'Y' AND s.cancel_by LIKE N'migration%'
GROUP BY b.产品编码, ISNULL(b.工序,N'组装'), b.单据编号, b.版本号, s.cancel_by, CONVERT(nvarchar(19), s.cancel_at, 120)
ORDER BY b.产品编码, b.单据编号;
GO
SELECT ISNULL(s.cancel_by,N'(空)') AS 作废人, COUNT(DISTINCT s.doc_no) AS 张数
FROM yj_doc_status s WHERE s.panel_code='ASM_BOM' AND s.canceled='Y' GROUP BY s.cancel_by;
GO
