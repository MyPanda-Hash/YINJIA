SELECT COUNT(*) AS asm_全部行, SUM(CASE WHEN ISNULL(asp_cancel,'N')='Y' THEN 1 ELSE 0 END) AS asm_作废行,
       COUNT(DISTINCT [单据编号]) AS asm_单据数
FROM bs_asm_bom;
GO
SELECT 来源, COUNT(DISTINCT [单据编号]) AS 单据数, COUNT(*) AS 行数
FROM bs_asm_bom WHERE ISNULL(asp_cancel,'N')<>'Y'
GROUP BY 来源 ORDER BY 单据数 DESC;
GO
SELECT COUNT(*) AS mix_全部行, COUNT(DISTINCT [单据编号]) AS mix_单据数, COUNT(DISTINCT [产品编号]) AS mix_产品数
FROM bs_mix_bom;
GO
SELECT 单据编号, 产品编号, ISNULL(版本号,N'') AS 版本号, ISNULL(来源单号,N'') AS 来源单号,
       ISNULL(烧结类型,N'') AS 烧结类型, ISNULL(asp_cancel,N'') AS cancel
FROM bs_mix_bom ORDER BY 单据编号;
GO
SELECT s.doc_no, ISNULL(s.archived,'') AS archived, ISNULL(s.canceled,'') AS canceled,
       CONVERT(nvarchar(19), s.update_at, 120) AS upd
FROM yj_doc_status s WHERE s.panel_code IN ('RD_ASM_PROC','RD_MOLD_PROC','RD_X_SINTER')
ORDER BY s.panel_code, s.doc_no;
GO
