-- 烧结工艺清单 / X烧结工艺清单:各有多少已归档、多少能落到混料物料清单
SELECT 'RD_MOLD_PROC' AS 面板, COUNT(DISTINCT h.单据编号) AS 单据数,
       SUM(CASE WHEN ISNULL(s.archived,'N')='Y' THEN 1 ELSE 0 END) AS 已归档行数
FROM dbo.rd_mold_proc_head h
LEFT JOIN dbo.yj_doc_status s ON s.panel_code='RD_MOLD_PROC' AND s.doc_no=h.单据编号
UNION ALL
SELECT 'RD_X_SINTER', COUNT(DISTINCT h.单据编号),
       SUM(CASE WHEN ISNULL(s.archived,'N')='Y' THEN 1 ELSE 0 END)
FROM dbo.rd_x_sinter_head h
LEFT JOIN dbo.yj_doc_status s ON s.panel_code='RD_X_SINTER' AND s.doc_no=h.单据编号
