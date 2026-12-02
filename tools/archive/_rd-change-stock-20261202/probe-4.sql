SET NOCOUNT ON;
PRINT '--- yj_change_dept 列 ---';
SELECT c.name, t.name AS type, c.is_nullable FROM sys.columns c JOIN sys.types t ON t.user_type_id=c.user_type_id WHERE c.object_id=OBJECT_ID('yj_change_dept') ORDER BY c.column_id;
PRINT '--- yj_change_dept 全行 ---';
SELECT * FROM yj_change_dept ORDER BY sort;
PRINT '--- yj_user 列(关键) ---';
SELECT c.name, t.name AS type FROM sys.columns c JOIN sys.types t ON t.user_type_id=c.user_type_id WHERE c.object_id=OBJECT_ID('yj_user') AND c.name IN (N'username',N'real_name',N'dept_id',N'enabled') ORDER BY c.column_id;
