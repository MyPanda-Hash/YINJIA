-- 只读:设计「产成品入库单明细 备注」字段
SELECT panel_code, place, seq, label, col_name, data_type, width, editable, required, hidden, visible, alias, label_en, col_group, tab_key
FROM yj_field WHERE panel_code='FINISH_IN' AND place='detail' ORDER BY seq, id;
GO
SELECT TOP 20 panel_code, place, seq, label, col_name, data_type, width, editable, required, hidden, visible, alias, label_en
FROM yj_field WHERE label IN (N'备注',N'明细备注') AND place LIKE '%detail%' ORDER BY panel_code;
GO
SELECT c.name AS 列名, t.name AS 类型, c.max_length AS 长度, c.is_nullable AS 可空
FROM sys.columns c JOIN sys.types t ON t.user_type_id=c.user_type_id
WHERE c.object_id=OBJECT_ID('dbo.bl_finish_in') AND c.name=N'备注';
GO
SELECT scope, ref_key, locale, text, source FROM yj_translation WHERE scope='field' AND ref_key IN (N'备注',N'明细备注','Remark','Detail Remarks');
GO
SELECT seq, label, col_name FROM yj_field WHERE panel_code='MATERIAL_OUT' AND place LIKE '%detail%' ORDER BY seq;
