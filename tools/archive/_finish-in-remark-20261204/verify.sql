-- 只读:两个账套核对
SELECT DB_NAME() AS 库, panel_code, place, seq, label, col_name, data_type, width, editable, required, hidden, visible, label_en
FROM yj_field WHERE panel_code='FINISH_IN' AND col_name=N'备注';
GO
SELECT DB_NAME() AS 库, COUNT(*) AS 明细字段数,
       SUM(CASE WHEN visible=1 AND hidden=0 THEN 1 ELSE 0 END) AS 明细可见列
FROM yj_field WHERE panel_code='FINISH_IN' AND place LIKE '%detail%';
GO
SELECT DB_NAME() AS 库, locale, text FROM yj_translation WHERE scope='field' AND ref_key=N'备注' AND locale IN ('en','ja');
