SET NOCOUNT ON;
SELECT 'PANEL' AS 段, panel_code, panel_name, mode, main_table, view_name, doc_table FROM yj_panel WHERE panel_code IN ('QC_CATALOG','QC_INSP_REC_DETAIL','QC_INSP_REC','QC_INSP');
SELECT 'FIELDS_CATALOG' AS 段, id, label, col_name, data_type, seq, visible, hidden, place FROM yj_field WHERE panel_code='QC_CATALOG' ORDER BY seq, id;
SELECT 'VIEWS' AS 段, name FROM sys.views WHERE name LIKE '%qc_catalog%' OR name LIKE '%qc_insp_rec%';
