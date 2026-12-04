SELECT panel_code, place, seq, label, col_name FROM yj_field
WHERE panel_code='PURCHASE_IN' AND label=N'备注';
GO
SELECT panel_code, place, seq, label FROM yj_field
WHERE panel_code='FINISH_IN' AND label=N'备注';
