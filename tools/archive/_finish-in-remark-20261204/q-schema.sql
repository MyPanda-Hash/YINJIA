SELECT c.name AS 列, c.is_nullable AS 可空, c.is_identity AS 自增, t.name AS 类型
FROM sys.columns c JOIN sys.types t ON t.user_type_id=c.user_type_id
WHERE c.object_id=OBJECT_ID('dbo.yj_field') ORDER BY c.column_id;
GO
SELECT TOP 5 panel_code, place, seq, label, col_name, width, editable, visible, label_en
FROM yj_field WHERE panel_code='PURCHASE_IN' AND label=N'备注';
GO
SELECT COUNT(*) AS 表头备注字段 FROM yj_field WHERE panel_code='FINISH_IN' AND col_name=N'备注' AND place LIKE '%header%';
