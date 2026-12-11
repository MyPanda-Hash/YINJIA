SET NOCOUNT ON;
SELECT 'PANEL' AS 段, panel_code, panel_name, mode, head_table, line_table, group_col, pk_col, code_col, detail_key, config FROM yj_panel WHERE panel_code IN ('QC_CATALOG','QC_INSP_REC_DETAIL');
SELECT 'FIELDS' AS 段, panel_code, id, label, col_name, data_type, dict_sql, seq, visible, hidden, place FROM yj_field WHERE panel_code IN ('QC_CATALOG','QC_INSP_REC_DETAIL') ORDER BY panel_code, seq, id;
SELECT 'VIEWS' AS 段, name FROM sys.views WHERE name LIKE '%qc_catalog%' OR name LIKE '%qc_insp_rec%';
