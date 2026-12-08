SET NOCOUNT ON;
SELECT c.name FROM sys.columns c WHERE c.object_id = OBJECT_ID(N'dbo.yj_doc_status') ORDER BY c.column_id;
SELECT TOP 10 * FROM yj_doc_status WHERE panel_code IN (N'QC_PROC_INSP',N'QC_ASM_INSP') ORDER BY id DESC;
