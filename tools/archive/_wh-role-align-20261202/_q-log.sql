SET NOCOUNT ON; SELECT DB_NAME() AS db, (SELECT COUNT(*) FROM yj_schema_log) AS n; SELECT TOP 3 script_name, applied_at FROM yj_schema_log ORDER BY applied_at DESC;
