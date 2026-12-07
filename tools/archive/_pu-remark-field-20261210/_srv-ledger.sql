SET NOCOUNT ON;
SELECT DB_NAME() AS 库, (SELECT COUNT(*) FROM yj_schema_log) AS 台账条数;
