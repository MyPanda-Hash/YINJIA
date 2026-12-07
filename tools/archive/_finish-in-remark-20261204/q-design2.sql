SELECT panel_code, place, seq, label, col_name, data_type, width, editable, required, hidden, visible, label_en
FROM yj_field WHERE label LIKE N'%备注%' AND place LIKE '%detail%' ORDER BY panel_code, seq;
GO
SELECT c.name AS 列名, t.name AS 类型, c.max_length AS 长度, c.is_nullable AS 可空
FROM sys.columns c JOIN sys.types t ON t.user_type_id=c.user_type_id
WHERE c.object_id=OBJECT_ID('dbo.bl_finish_in') AND c.name=N'备注';
GO
SELECT scope, ref_key, locale, text, source FROM yj_translation WHERE scope='field' AND ref_key IN (N'备注',N'明细备注');
GO
SELECT seq, label, col_name, data_type FROM yj_field WHERE panel_code='MATERIAL_OUT' AND place LIKE '%detail%' ORDER BY seq;
GO
SELECT COUNT(*) AS 已有该字段 FROM yj_field WHERE panel_code='FINISH_IN' AND place LIKE '%detail%' AND col_name=N'备注';
