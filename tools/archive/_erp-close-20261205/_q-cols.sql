SET NOCOUNT ON;
PRINT '=== bl_pu_order 全部列 ===';
SELECT c.column_id AS id, c.name AS 列名, t.name AS 类型
FROM sys.columns c JOIN sys.types t ON t.user_type_id = c.user_type_id
WHERE c.object_id = OBJECT_ID(N'dbo.bl_pu_order')
ORDER BY c.column_id;
