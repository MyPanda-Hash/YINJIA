SET NOCOUNT ON;
SELECT t.name AS table_name, c.name AS column_name
FROM sys.columns c JOIN sys.tables t ON t.object_id = c.object_id
WHERE t.name IN (N'bd_pu_label', N'bl_pu_label')
ORDER BY t.name, c.column_id;
