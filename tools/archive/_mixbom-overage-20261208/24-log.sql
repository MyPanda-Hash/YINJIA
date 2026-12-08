SET NOCOUNT ON;
SELECT script_name,LEFT(content_hash,12) AS hash12,CONVERT(varchar(19),applied_at,120) AS applied_at FROM yj_schema_log WHERE script_name='migrate-mix-bom-overage-20261208.sql';
GO
