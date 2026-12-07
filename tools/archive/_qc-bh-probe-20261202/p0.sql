SET NOCOUNT ON;
SELECT c.name FROM sys.columns c WHERE c.object_id=OBJECT_ID('dbo.yj_panel') ORDER BY c.column_id;
SELECT TOP 5 * FROM dbo.yj_panel WHERE panel_code IN ('QC_BHC','QC_BHCP','QC_PROC_INSP','QC_ASM_INSP');
