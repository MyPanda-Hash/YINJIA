SET NOCOUNT ON;
PRINT '== selfmade doc / status ==';
SELECT 单据编号, 材料名, 主批次, asp_user1 FROM rd_selfmade_head WHERE 单据编号 = N'ZL-2026-12-0004';
SELECT COUNT(*) AS detail_rows FROM rd_selfmade_detail WHERE 单据编号 = N'ZL-2026-12-0004';
SELECT panel_code, doc_no, saved, pending, shr, canceled FROM yj_doc_status WHERE doc_no IN (N'ZL-2026-12-0004');

PRINT '== auto QC record ==';
SELECT 单据编号, 物料名称, 主批次, 来源单号, asp_user1 FROM qc_self_insp_rec WHERE 来源单号 = N'ZL-2026-12-0004';
SELECT d.单据编号, COUNT(*) AS detail_rows FROM qc_self_insp_rec_detail d
 JOIN qc_self_insp_rec r ON r.单据编号 = d.单据编号 WHERE r.来源单号 = N'ZL-2026-12-0004' GROUP BY d.单据编号;
SELECT doc_no, saved, canceled FROM yj_doc_status WHERE panel_code = N'QC_SELF_INSP_REC'
 AND doc_no IN (SELECT 单据编号 FROM qc_self_insp_rec WHERE 来源单号 = N'ZL-2026-12-0004');
SELECT COUNT(*) AS approval_rows FROM yj_form_approval
 WHERE form_no IN (SELECT 单据编号 FROM qc_self_insp_rec WHERE 来源单号 = N'ZL-2026-12-0004');
