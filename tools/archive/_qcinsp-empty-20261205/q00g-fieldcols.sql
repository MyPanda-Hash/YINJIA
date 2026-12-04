SET NOCOUNT ON;
SELECT c.name + ' : ' + ty.name AS 列 FROM sys.columns c JOIN sys.tables t ON t.object_id=c.object_id
JOIN sys.types ty ON ty.user_type_id=c.user_type_id WHERE t.name='yj_field' ORDER BY c.column_id;
