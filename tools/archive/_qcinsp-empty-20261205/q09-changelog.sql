SET NOCOUNT ON;
SELECT N'【yj_archive_change_log】' AS k, * FROM dbo.yj_archive_change_log
WHERE doc_no IN (N'IJ-2026-11-0005', N'IJ-2026-12-0002') OR CAST([doc_no] AS nvarchar(200)) LIKE N'%IJ-2026-1%';

SELECT N'【yj_doc_modify_log 全部列】' AS k, COUNT(*) AS n FROM dbo.yj_doc_modify_log;
SELECT c.name FROM sys.columns c JOIN sys.tables t ON t.object_id=c.object_id WHERE t.name='yj_doc_modify_log' ORDER BY c.column_id;
