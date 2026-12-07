-- 1) 工序分布
SELECT ISNULL(工序,N'(空)') AS 工序, COUNT(DISTINCT 单据编号) AS 单据数
FROM bs_asm_bom WHERE ISNULL(asp_cancel,'N')<>'Y' GROUP BY 工序;
GO
-- 2) 默认BOM 分布
SELECT ISNULL(默认BOM,N'(空)') AS 默认BOM, COUNT(DISTINCT 单据编号) AS 单据数
FROM bs_asm_bom WHERE ISNULL(asp_cancel,'N')<>'Y' GROUP BY 默认BOM;
GO
-- 3) 同产品多张:各张的版本号/默认BOM,并标出「领料会选中的那张」与「版本最新那张」
WITH live AS (
  SELECT DISTINCT b.产品编码, b.单据编号, ISNULL(b.版本号,N'') AS 版本号, ISNULL(b.默认BOM,N'') AS 默认BOM, ISNULL(b.来源,N'') AS 来源
  FROM bs_asm_bom b
  WHERE ISNULL(b.asp_cancel,'N')<>'Y' AND b.工序=N'组装'
    AND NOT EXISTS (SELECT 1 FROM yj_doc_status s WHERE s.panel_code='ASM_BOM' AND s.doc_no=b.单据编号 AND s.canceled='Y')
), multi AS (SELECT 产品编码 FROM live GROUP BY 产品编码 HAVING COUNT(*)>1)
SELECT l.*,
  ROW_NUMBER() OVER (PARTITION BY l.产品编码 ORDER BY CASE WHEN l.默认BOM=N'是' THEN 0 ELSE 1 END, l.版本号 DESC, l.单据编号 DESC) AS 领料选中序,
  ROW_NUMBER() OVER (PARTITION BY l.产品编码 ORDER BY l.版本号 DESC, l.单据编号 DESC) AS 版本新序
FROM live l JOIN multi m ON m.产品编码=l.产品编码
ORDER BY l.产品编码, 版本新序;
GO
