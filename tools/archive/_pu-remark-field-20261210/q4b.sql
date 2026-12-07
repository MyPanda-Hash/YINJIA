SET NOCOUNT ON;
SELECT c.name AS 列名, t.name AS 类型 FROM sys.columns c JOIN sys.types t ON t.user_type_id=c.user_type_id
WHERE c.object_id = OBJECT_ID(N'dbo.yj_schema_log') ORDER BY c.column_id;
