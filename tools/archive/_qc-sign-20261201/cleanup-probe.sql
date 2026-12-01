SET NOCOUNT ON;
DECLARE @nos TABLE(n nvarchar(50));
INSERT INTO @nos VALUES (N'JJF-2026-12-0001'),(N'SCP-2026-12-0001'),(N'SCY-2026-12-0001'),(N'BHZ-2026-12-0001');
SELECT 'qc_jjf' t, COUNT(*) c FROM qc_jjf WHERE 单据编号 IN (SELECT n FROM @nos)
UNION ALL SELECT 'qc_scp', COUNT(*) FROM qc_scp WHERE 单据编号 IN (SELECT n FROM @nos)
UNION ALL SELECT 'qc_scy', COUNT(*) FROM qc_scy WHERE 单据编号 IN (SELECT n FROM @nos)
UNION ALL SELECT 'qc_bhz', COUNT(*) FROM qc_bhz WHERE 单据编号 IN (SELECT n FROM @nos)
UNION ALL SELECT 'yj_doc_status', COUNT(*) FROM yj_doc_status WHERE doc_no IN (SELECT n FROM @nos)
UNION ALL SELECT 'yj_form_approval', COUNT(*) FROM yj_form_approval WHERE form_no IN (SELECT n FROM @nos)
UNION ALL SELECT 'yj_message', COUNT(*) FROM yj_message WHERE ISNULL(单据编号,'') IN (SELECT n FROM @nos)
UNION ALL SELECT 'yj_attachment', COUNT(*) FROM yj_attachment WHERE ISNULL(doc_no,'') IN (SELECT n FROM @nos)
UNION ALL SELECT 'yj_doc_annotation', COUNT(*) FROM yj_doc_annotation WHERE ISNULL(doc_no,'') IN (SELECT n FROM @nos);
