SET NOCOUNT ON;
SELECT d.id, d.物料编码, d.批次号, d.检验单号, d.检验数据记录单号, d.检验状态
  FROM dbo.qc_catalog_detail d
 WHERE ISNULL(d.asp_cancel, 'N') <> 'Y'
   AND ISNULL(d.检验状态, N'') <> N'已完成检验'
   AND (
         EXISTS (SELECT 1 FROM dbo.yj_doc_status s
                  WHERE s.panel_code = N'QC_INSP' AND s.doc_no = d.检验单号 AND ISNULL(s.canceled, 'N') = 'Y')
      OR EXISTS (SELECT 1 FROM dbo.yj_doc_status s
                  WHERE s.panel_code = N'QC_INSP_REC' AND s.doc_no = d.检验数据记录单号 AND ISNULL(s.canceled, 'N') = 'Y')
       )
   AND EXISTS (SELECT 1 FROM dbo.qc_catalog_detail k
                WHERE ISNULL(k.asp_cancel, 'N') <> 'Y'
                  AND ISNULL(k.检验状态, N'') = N'已完成检验'
                  AND k.id <> d.id
                  AND ISNULL(k.物料编码, N'') = ISNULL(d.物料编码, N'')
                  AND ISNULL(k.批次号, N'') = ISNULL(d.批次号, N''))
 ORDER BY d.id;
