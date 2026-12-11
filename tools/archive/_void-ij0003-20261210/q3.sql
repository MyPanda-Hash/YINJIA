SET NOCOUNT ON;
SELECT 'BY_DOC' AS 段, * FROM yj_doc_status WHERE doc_no LIKE '%12-0003%' ORDER BY doc_no;
SELECT 'BY_PANEL' AS 段, panel_code, doc_no, shr, shsj, canceled, cancel_by, cancel_at, pending, pending_by, pending_at, update_at, archived, saved FROM yj_doc_status WHERE panel_code IN ('QC_INSP','QC_CATALOG','QC_INSP_REC') AND doc_no LIKE '%2026-12%' ORDER BY doc_no;
SELECT 'PANELS' AS 段, panel_code, panel_name FROM yj_panel WHERE panel_code LIKE 'QC%';
