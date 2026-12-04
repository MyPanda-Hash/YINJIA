SET NOCOUNT ON;
SELECT c.name + ' : ' + ty.name AS 列 FROM sys.columns c JOIN sys.tables t ON t.object_id=c.object_id
JOIN sys.types ty ON ty.user_type_id=c.user_type_id WHERE t.name='yj_usage_log' ORDER BY c.column_id;
SELECT COUNT(*) AS 行数, MIN(created_at) AS 起, MAX(created_at) AS 止 FROM dbo.yj_usage_log;
