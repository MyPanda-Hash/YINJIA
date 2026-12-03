SELECT c.name, t.name AS typ, c.max_length, c.is_nullable FROM sys.columns c JOIN sys.types t ON t.user_type_id=c.user_type_id WHERE c.object_id=OBJECT_ID('yj_field') ORDER BY c.column_id
