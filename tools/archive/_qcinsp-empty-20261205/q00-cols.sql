SET NOCOUNT ON;
SELECT t.name AS 表, c.name AS 列
FROM sys.columns c JOIN sys.tables t ON t.object_id = c.object_id
WHERE t.name IN ('qc_insp','qc_insp_detail') ORDER BY t.name, c.column_id;
