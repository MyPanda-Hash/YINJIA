SET NOCOUNT ON;
SELECT c.name AS 列, ty.name AS 类型, c.max_length
FROM sys.columns c JOIN sys.tables t ON t.object_id = c.object_id
JOIN sys.types ty ON ty.user_type_id = c.user_type_id
WHERE t.name = 'form_flow_link' ORDER BY c.column_id;
