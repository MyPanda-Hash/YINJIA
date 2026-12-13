SET NOCOUNT ON;
SELECT 'TABLES' AS 段, name FROM sys.tables WHERE name LIKE '%qc_insp%' OR name LIKE '%flow_link%' OR name LIKE '%qc_catalog%';
SELECT 'STATUS' AS 段, panel_code, doc_no, creator, create_time, pending, canceled, archived, canceled_time, canceled_by, auditor, audit_time
FROM yj_doc_status WHERE doc_no LIKE 'IJ-2026-12-%';
SELECT 'HEAD' AS 段, * FROM qc_insp WHERE 单据编号 LIKE 'IJ-2026-12-%';
