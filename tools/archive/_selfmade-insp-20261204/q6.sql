SELECT c.name, t.name AS typ FROM sys.columns c JOIN sys.types t ON t.user_type_id=c.user_type_id WHERE c.object_id = OBJECT_ID(N'dbo.bl_finish_in') ORDER BY c.column_id;
