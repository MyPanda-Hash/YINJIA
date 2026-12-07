SELECT panel_code, panel_name, mode, line_table, pk_col, date_col, page_size
  FROM yj_panel
 WHERE panel_code IN (N'QC_PROC_INSP_DETAIL', N'QC_ASM_INSP_DETAIL')
 ORDER BY panel_code;
