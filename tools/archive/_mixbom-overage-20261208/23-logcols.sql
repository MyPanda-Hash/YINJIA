SET NOCOUNT ON;
SELECT c.name FROM sys.columns c WHERE c.object_id=OBJECT_ID('yj_schema_log') ORDER BY c.column_id;
GO
