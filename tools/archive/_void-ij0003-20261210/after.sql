SET NOCOUNT ON;
SELECT 'CAT135' AS 段, id, 单据编号, 物料名称, 物料编码, 批次号, 检验状态, 检验单号, 检验数据记录单号, asp_cancel, asp_user1, asp_time1, asp_user2, asp_time2 FROM qc_catalog_detail WHERE id IN (74,84,85,86,135) ORDER BY id;
SELECT 'STATUS135' AS 段, panel_code, doc_no, canceled, cancel_by, cancel_at, shr, shsj, pending, pending_by, pending_at, saved FROM yj_doc_status WHERE doc_no IN ('IJ-2026-12-0032','JYSJ-2026-12-0053','IJ-2026-12-0003') ORDER BY doc_no;
SELECT 'TIME' AS 段, SYSDATETIME() AS 服务器时间;
