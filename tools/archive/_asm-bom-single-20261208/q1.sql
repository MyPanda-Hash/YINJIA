-- 组装物料清单(ASM_BOM)是否存在「同一产品多张活清单」
SELECT N'ASM_BOM' AS 面板,
       COUNT(*) AS 产品数,
       SUM(CASE WHEN n > 1 THEN 1 ELSE 0 END) AS 多张产品数,
       MAX(n) AS 最多张数
FROM (
    SELECT b.[产品编码] AS p, COUNT(DISTINCT b.[单据编号]) AS n
    FROM bs_asm_bom b
    WHERE ISNULL(b.asp_cancel, 'N') <> 'Y'
      AND NOT EXISTS (SELECT 1 FROM yj_doc_status s
                      WHERE s.panel_code = 'ASM_BOM' AND s.doc_no = b.[单据编号] AND s.canceled = 'Y')
    GROUP BY b.[产品编码]
) t;
GO
SELECT N'MIX_BOM' AS 面板,
       COUNT(*) AS 产品数,
       SUM(CASE WHEN n > 1 THEN 1 ELSE 0 END) AS 多张产品数,
       MAX(n) AS 最多张数
FROM (
    SELECT b.[产品编号] AS p, COUNT(DISTINCT b.[单据编号]) AS n
    FROM bs_mix_bom b
    WHERE ISNULL(b.asp_cancel, 'N') <> 'Y'
      AND NOT EXISTS (SELECT 1 FROM yj_doc_status s
                      WHERE s.panel_code = 'MIX_BOM' AND s.doc_no = b.[单据编号] AND s.canceled = 'Y')
    GROUP BY b.[产品编号]
) t;
GO
-- 组装侧多张产品的明细:每张单看来源/版本号/默认BOM/行数
SELECT TOP 40 b.[产品编码], b.[单据编号], MAX(ISNULL(b.[默认BOM], N'')) AS 默认BOM,
       MAX(ISNULL(b.[版本号], N'')) AS 版本号, MAX(ISNULL(b.[来源], N'')) AS 来源,
       COUNT(*) AS 行数
FROM bs_asm_bom b
WHERE ISNULL(b.asp_cancel, 'N') <> 'Y'
  AND NOT EXISTS (SELECT 1 FROM yj_doc_status s
                  WHERE s.panel_code = 'ASM_BOM' AND s.doc_no = b.[单据编号] AND s.canceled = 'Y')
  AND b.[产品编码] IN (
      SELECT b2.[产品编码] FROM bs_asm_bom b2
      WHERE ISNULL(b2.asp_cancel, 'N') <> 'Y'
        AND NOT EXISTS (SELECT 1 FROM yj_doc_status s2
                        WHERE s2.panel_code = 'ASM_BOM' AND s2.doc_no = b2.[单据编号] AND s2.canceled = 'Y')
      GROUP BY b2.[产品编码] HAVING COUNT(DISTINCT b2.[单据编号]) > 1)
GROUP BY b.[产品编码], b.[单据编号]
ORDER BY b.[产品编码], b.[单据编号];
GO
-- 组装物料清单里「来源=组装工艺清单…」的单据张数 vs 总张数
SELECT SUM(CASE WHEN 来源 LIKE N'组装工艺清单%' THEN 1 ELSE 0 END) AS 工艺清单回填张数,
       COUNT(*) AS 活清单总张数
FROM (
    SELECT b.[单据编号], MAX(ISNULL(b.[来源], N'')) AS 来源
    FROM bs_asm_bom b
    WHERE ISNULL(b.asp_cancel, 'N') <> 'Y'
      AND NOT EXISTS (SELECT 1 FROM yj_doc_status s
                      WHERE s.panel_code = 'ASM_BOM' AND s.doc_no = b.[单据编号] AND s.canceled = 'Y')
    GROUP BY b.[单据编号]
) t;
GO
