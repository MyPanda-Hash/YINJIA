SET NOCOUNT ON;
SELECT panel_code, label, col_name, place, seq, required, editable, hidden, visible, data_type, ISNULL(dict_sql,N'') AS dict_sql
FROM yj_field
WHERE panel_code IN (N'QC_PROC_INSP', N'QC_ASM_INSP')
ORDER BY panel_code, place, seq, id;
