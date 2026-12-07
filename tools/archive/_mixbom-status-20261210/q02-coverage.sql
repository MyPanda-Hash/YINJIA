SET NOCOUNT ON;
PRINT '=== B. 每个产品有几张「取数口径内」的清单(MixBomService.of 的同款条件)===';
;WITH ok AS (
  SELECT b.产品编号, b.单据编号, ISNULL(b.状态,N'启用') AS 状态, ISNULL(b.版本号,N'') AS 版本号
  FROM dbo.bs_mix_bom b
  WHERE ISNULL(b.asp_cancel,'N') <> 'Y'
    AND ISNULL(b.[状态],N'启用') <> N'停用'
    AND NOT EXISTS (SELECT 1 FROM dbo.yj_doc_status s
                     WHERE s.panel_code='MIX_BOM' AND s.doc_no=b.单据编号 AND s.canceled='Y')
  GROUP BY b.产品编号, b.单据编号, ISNULL(b.状态,N'启用'), ISNULL(b.版本号,N'')
)
SELECT 产品编号, COUNT(*) AS 可取清单张数,
       STRING_AGG(单据编号 + N'[' + 状态 + N']', N' , ') AS 明细
FROM ok GROUP BY 产品编号 ORDER BY 可取清单张数 DESC, 产品编号;

PRINT '=== C. wo_mix 工单产品 vs 清单命中(MixBomService 候选归一:原值 / 去 **TB / 再去 -tb)===';
SELECT TOP 60 p.dm AS 工单产品编码, p.mc AS 产品名称,
       COUNT(*) AS 工单行数,
       (SELECT COUNT(DISTINCT b2.产品编号) FROM dbo.bs_mix_bom b2
         WHERE b2.产品编号 IN (
             p.dm, LTRIM(RTRIM(LEFT(p.dm, LEN(p.dm) - CASE WHEN LOWER(RIGHT(p.dm,4))='**tb' THEN 4 ELSE 0 END))),
             LTRIM(RTRIM(LEFT(
               LTRIM(RTRIM(LEFT(p.dm, LEN(p.dm) - CASE WHEN LOWER(RIGHT(p.dm,4))='**tb' THEN 4 ELSE 0 END))),
               LEN(LTRIM(RTRIM(LEFT(p.dm, LEN(p.dm) - CASE WHEN LOWER(RIGHT(p.dm,4))='**tb' THEN 4 ELSE 0 END))))
               - CASE WHEN LOWER(RIGHT(LTRIM(RTRIM(LEFT(p.dm, LEN(p.dm) - CASE WHEN LOWER(RIGHT(p.dm,4))='**tb' THEN 4 ELSE 0 END))),3))='-tb' THEN 3 ELSE 0 END))
           ))
         AND ISNULL(b2.asp_cancel,'N') <> 'Y'
         AND ISNULL(b2.[状态],N'启用') <> N'停用'
       ) AS 有清单的产品数
FROM dbo.plang p
WHERE ISNULL(p.asp_cancel,'N') <> 'Y'
GROUP BY p.dm, p.mc
ORDER BY 有清单的产品数 DESC, p.dm;
