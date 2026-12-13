SET NOCOUNT ON;
SELECT 'ORPHAN_CAT_ALIVE' AS 段, d.id, d.单据编号 AS 目录单, d.物料名称, d.物料编码, d.批次号, d.检验状态, d.检验单号, d.检验数据记录单号,
       si.status AS 检验单状态, sr.status AS 记录状态
FROM qc_catalog_detail d
OUTER APPLY (SELECT TOP 1 s.doc_no, s.canceled,
        CASE WHEN ISNULL(s.canceled,'N')='Y' THEN N'已作废'
             WHEN s.pending='Y' THEN N'审批中'
             WHEN s.shr IS NOT NULL AND s.shr<>N'' THEN N'已审核'
             WHEN ISNULL(s.archived,'N')='Y' THEN N'已归档'
             ELSE N'草稿' END AS status
    FROM yj_doc_status s WHERE s.panel_code=N'QC_INSP' AND s.doc_no=d.检验单号) si
OUTER APPLY (SELECT TOP 1 s.doc_no, s.canceled,
        CASE WHEN ISNULL(s.canceled,'N')='Y' THEN N'已作废'
             WHEN s.pending='Y' THEN N'审批中'
             WHEN s.shr IS NOT NULL AND s.shr<>N'' THEN N'已审核'
             WHEN ISNULL(s.archived,'N')='Y' THEN N'已归档'
             ELSE N'草稿' END AS status
    FROM yj_doc_status s WHERE s.panel_code=N'QC_INSP_REC' AND s.doc_no=d.检验数据记录单号) sr
WHERE ISNULL(d.asp_cancel,'N')<>'Y'
  AND ISNULL(d.检验状态,N'')<>N'已完成检验'
  AND (si.status = N'已作废' OR sr.status = N'已作废')
ORDER BY d.id;
