SELECT panel_code, panel_name, mode, line_table, pk_col, date_col, page_size
  FROM yj_panel
 WHERE panel_code IN (N'QC_PROC_INSP_DETAIL', N'QC_ASM_INSP_DETAIL')
 ORDER BY panel_code;

SELECT panel_code, id, place, col_name, label, data_type, seq, visible, hidden
  FROM yj_field
 WHERE panel_code IN (N'QC_PROC_INSP_DETAIL', N'QC_ASM_INSP_DETAIL')
 ORDER BY panel_code, place, seq, id;

SELECT script_name, LEFT(content_sha256, 12) AS sha12, applied_at
  FROM yj_schema_log
 WHERE script_name LIKE N'%qc-insp-detail%' OR script_name LIKE N'%qc-ship-detail%'
 ORDER BY applied_at;
