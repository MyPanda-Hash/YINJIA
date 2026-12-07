-- 13 张「默认BOM=是」的清单:它们是不是同产品里最旧的那张?
WITH live AS (
  SELECT DISTINCT b.产品编码, b.单据编号, ISNULL(b.版本号,N'') AS 版本号, ISNULL(b.默认BOM,N'') AS 默认BOM,
         ISNULL(b.状态,N'') AS 状态, ISNULL(b.来源,N'') AS 来源
  FROM bs_asm_bom b
  WHERE ISNULL(b.asp_cancel,'N')<>'Y'
    AND NOT EXISTS (SELECT 1 FROM yj_doc_status s WHERE s.panel_code='ASM_BOM' AND s.doc_no=b.单据编号 AND s.canceled='Y')
)
SELECT l.产品编码, l.单据编号, l.版本号, l.默认BOM, l.状态, l.来源,
       (SELECT COUNT(*) FROM live x WHERE x.产品编码=l.产品编码) AS 同产品张数,
       (SELECT MAX(x.版本号) FROM live x WHERE x.产品编码=l.产品编码) AS 同产品最大版本号
FROM live l WHERE l.默认BOM=N'是' ORDER BY l.产品编码;
GO
-- 停用/启用分布
SELECT ISNULL(状态,N'(空)') AS 状态, COUNT(DISTINCT 单据编号) AS 单据数 FROM bs_asm_bom
WHERE ISNULL(asp_cancel,'N')<>'Y' GROUP BY 状态;
GO
