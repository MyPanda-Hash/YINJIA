SET NOCOUNT ON;
SELECT c.name AS 列 FROM sys.columns c JOIN sys.tables t ON t.object_id=c.object_id WHERE t.name='yj_form_approval' ORDER BY c.column_id;

SELECT a.* FROM dbo.yj_form_approval a
WHERE a.form_no IN (N'IJ-2026-11-0005', N'IJ-2026-12-0002') ORDER BY a.form_no, a.id;
