SELECT place, label, col_name, data_type, seq, editable, required, hidden, visible FROM yj_field WHERE panel_code=N'FINISH_IN' ORDER BY place, seq;
SELECT '=== QC_BHZ dict' AS x;
SELECT label, dict_sql FROM yj_field WHERE panel_code=N'QC_BHZ' AND label IN (N'问题来源',N'处理意见');
