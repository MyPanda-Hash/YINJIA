SELECT panel_code, panel_name, head_table, line_table, prefix, date_col, code_col FROM yj_panel WHERE panel_code IN (N'FINISH_IN',N'QC_BHZ');
SELECT '--- 1' AS x;
SELECT label, col_name, place, seq, visible, hidden FROM yj_field WHERE panel_code=N'FINISH_IN' AND (label LIKE N'%单据%' OR label LIKE N'%批号%' OR label LIKE N'%业务%' OR label LIKE N'%入库类别%' OR label LIKE N'%产品编码%' OR label LIKE N'%仓库%' OR label LIKE N'%来源%');
SELECT '--- 2' AS x;
SELECT TABLE_NAME, COLUMN_NAME, DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME IN (N'bl_finish_in',N'bd_finish_in') ORDER BY TABLE_NAME, ORDINAL_POSITION;
