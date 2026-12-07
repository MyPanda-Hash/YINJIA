SELECT panel_code, label, col_name, data_type, place, seq, editable, required, hidden, visible FROM yj_field WHERE panel_code = N'FINISH_IN' ORDER BY place, seq;
SELECT '---' AS x;
SELECT panel_code FROM yj_panel WHERE panel_code IN (N'QC_SELF_INSP_REC',N'QC_BHZ',N'FINISH_IN');
SELECT '---' AS x;
SELECT label, col_name, place, seq FROM yj_field WHERE panel_code = N'RD_SELFMADE' ORDER BY place, seq;
