SET NOCOUNT ON;
SELECT TOP 20 s.doc_no, s.panel_code, s.status, s.canceled, s.saved
FROM yj_doc_status s
WHERE s.panel_code IN (N'QC_PROC_INSP',N'QC_ASM_INSP')
ORDER BY s.id DESC;
