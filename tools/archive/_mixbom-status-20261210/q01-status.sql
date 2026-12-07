SELECT TOP 5
       b.单据编号 AS 清单号,
       MAX(ISNULL(b.状态,N'<NULL>')) AS 状态,
       COUNT(*) AS 行数,
       MAX(ISNULL(b.版本号,N'')) AS 版本号,
       MAX(ISNULL(b.烧结类型,N'')) AS 烧结类型,
       MAX(ISNULL(b.来源单号,N'')) AS 来源单号,
       SUM(CASE WHEN ISNULL(b.asp_cancel,'N')='Y' THEN 1 ELSE 0 END) AS 软删行,
       (SELECT TOP 1 ISNULL(s.canceled,'N') FROM dbo.yj_doc_status s
         WHERE s.panel_code='MIX_BOM' AND s.doc_no=b.单据编号) AS 单据作废,
       (SELECT TOP 1 s.shr FROM dbo.yj_doc_status s
         WHERE s.panel_code='MIX_BOM' AND s.doc_no=b.单据编号) AS 审核人,
       (SELECT TOP 1 ISNULL(s.pending,'N') FROM dbo.yj_doc_status s
         WHERE s.panel_code='MIX_BOM' AND s.doc_no=b.单据编号) AS 审批中
FROM dbo.bs_mix_bom b
GROUP BY b.单据编号
ORDER BY b.单据编号 DESC
