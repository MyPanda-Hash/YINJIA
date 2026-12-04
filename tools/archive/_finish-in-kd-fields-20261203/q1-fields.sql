SELECT place, seq, label, col_name, data_type, visible, hidden, editable, required, width, label_en
FROM yj_field WHERE panel_code='FINISH_IN' ORDER BY place, seq, id;
GO
SELECT 'bd_finish_in' AS 表, c.name AS 列名, t.name AS 类型, c.max_length AS 长度
FROM sys.columns c JOIN sys.types t ON t.user_type_id=c.user_type_id
WHERE c.object_id=OBJECT_ID('dbo.bd_finish_in') ORDER BY c.column_id;
GO
SELECT 'bl_finish_in' AS 表, c.name AS 列名, t.name AS 类型, c.max_length AS 长度
FROM sys.columns c JOIN sys.types t ON t.user_type_id=c.user_type_id
WHERE c.object_id=OBJECT_ID('dbo.bl_finish_in') ORDER BY c.column_id;
