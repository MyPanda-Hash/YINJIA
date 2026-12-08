SELECT panel_code, id, place, col_name, label, data_type, seq, visible, hidden
  FROM yj_field
 WHERE panel_code IN (N'QC_PROC_INSP_DETAIL', N'QC_ASM_INSP_DETAIL')
 ORDER BY panel_code, place, seq, id;
