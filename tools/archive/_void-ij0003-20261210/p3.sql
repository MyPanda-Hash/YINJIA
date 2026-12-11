SET NOCOUNT ON;
SELECT 'CAT' AS 段, id, 单据编号, 检测物料类别, 物料名称, 物料编码, 批次号, 数量, 检验状态, 是否合格, 检验单号, 检验数据记录单号, asp_cancel, asp_user1, asp_time1, asp_user2, asp_time2
FROM qc_catalog_detail WHERE 检验单号 IN ('IJ-2026-12-0003','IJ-2026-12-0004') OR 检验数据记录单号 LIKE 'JYSJ-2026-12-000%' ORDER BY id;
SELECT 'REC' AS 段, id, 单据编号, 单据日期, 物料编码, 物料名称, 来料检验单号, 检验结论, 不合格品处理单号, asp_user1, asp_time1, asp_user2, asp_time2, asp_cancel FROM qc_insp_rec WHERE 来料检验单号 IN ('IJ-2026-12-0003','IJ-2026-12-0004') OR 单据编号 LIKE 'JYSJ-2026-12-000%' ORDER BY id;
SELECT 'REC_STATUS' AS 段, panel_code, doc_no, shr, shsj, canceled, cancel_by, cancel_at, pending, pending_by, pending_at, saved, archived FROM yj_doc_status WHERE doc_no LIKE 'JYSJ-2026-12-000%' ORDER BY doc_no;
SELECT 'REC_DETAIL' AS 段, name FROM sys.tables WHERE name LIKE 'qc_insp_rec_detail%' OR name LIKE 'v_qc_insp%';
