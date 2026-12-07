SET NOCOUNT ON;
PRINT '--- bit 列 + 对应 yj_field 的 data_type 取值（全库样本）---';
SELECT TOP 20 f.panel_code, f.col_name, f.label, f.data_type, f.place, f.hidden, f.visible
FROM yj_field f
JOIN sys.tables tb ON tb.name = (SELECT head_table FROM yj_panel p WHERE p.panel_code = f.panel_code)
JOIN sys.columns c ON c.object_id = tb.object_id AND c.name = f.col_name
JOIN sys.types t ON t.user_type_id = c.user_type_id
WHERE t.name = 'bit' AND f.place = 'header'
ORDER BY f.panel_code, f.col_name;
PRINT '--- data_type 去重 ---';
SELECT data_type, COUNT(*) AS n FROM yj_field GROUP BY data_type ORDER BY n DESC;
PRINT '--- yj_field 表列 ---';
SELECT c.name, t.name FROM sys.columns c JOIN sys.types t ON t.user_type_id=c.user_type_id WHERE c.object_id=OBJECT_ID('yj_field') ORDER BY c.column_id;
PRINT '--- yj_change_dept 现状 ---';
SELECT * FROM yj_change_dept ORDER BY sort;
PRINT '--- yj_user 部门样本 ---';
SELECT username, real_name, dept_id FROM yj_user WHERE ISNULL(enabled,'1')='1' ORDER BY id;
