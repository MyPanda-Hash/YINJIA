SET NOCOUNT ON;
PRINT '--- yj_doc_status cols ---';
SELECT c.name, t.name AS type FROM sys.columns c JOIN sys.types t ON t.user_type_id=c.user_type_id WHERE c.object_id=OBJECT_ID('dbo.yj_doc_status') ORDER BY c.column_id;
PRINT '--- count ---';
SELECT COUNT(*) AS n FROM dbo.yj_doc_status;
PRINT '--- sample ---';
SELECT TOP 10 * FROM dbo.yj_doc_status ORDER BY id DESC;
