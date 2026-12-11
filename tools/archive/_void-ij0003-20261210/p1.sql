SET NOCOUNT ON;
SELECT 'DB' AS 段, DB_NAME() AS db;
SELECT 'STATUS' AS 段, panel_code, doc_no, shr, shsj, canceled, cancel_by, cancel_at, pending, pending_by, pending_at, update_at, saved, archived
FROM yj_doc_status WHERE doc_no LIKE 'IJ-2026-12-0003%' OR doc_no LIKE 'SL-2026-12-0038%';
SELECT 'HEAD' AS 段, id, 单据编号, 单据日期, 单据状态, asp_user1, asp_time1, asp_user2, asp_time2, asp_cancel, 暂收单号, 批次号, 批次键, 审核人
FROM qc_insp WHERE 单据编号 LIKE 'IJ-2026-12-%';
