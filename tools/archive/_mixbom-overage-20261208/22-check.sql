SET NOCOUNT ON;
SELECT COUNT(*) AS fields FROM yj_field WHERE panel_code='MIX_BOM' AND col_name IN (N'理论最高灌料重量g',N'超额数量');
GO
SELECT COUNT(*) AS trs FROM yj_translation WHERE ref_key IN (N'超额数量%',N'理论最高灌料重量g');
GO
SELECT script,LEFT(hash,12) AS hash12,CONVERT(varchar(19),executed_at,120) AS executed_at FROM yj_schema_log WHERE script='migrate-mix-bom-overage-20261208.sql';
GO
