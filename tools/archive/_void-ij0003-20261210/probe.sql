SET NOCOUNT ON; SELECT 'DB='+DB_NAME() AS x; SELECT TOP 5 doc_no, panel_code, canceled, cancel_by, cancel_at FROM yj_doc_status WHERE doc_no LIKE 'IJ-2026-12%' ORDER BY doc_no DESC
