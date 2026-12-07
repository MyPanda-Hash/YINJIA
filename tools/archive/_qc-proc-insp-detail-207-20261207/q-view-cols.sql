SELECT v.name AS view_name, c.column_id, c.name AS col_name, t.name AS type_name, c.max_length
  FROM sys.views v
  JOIN sys.columns c ON c.object_id = v.object_id
  JOIN sys.types t ON t.user_type_id = c.user_type_id
 WHERE v.name IN (N'v_qc_proc_insp_detail', N'v_qc_asm_insp_detail')
 ORDER BY v.name, c.column_id;
