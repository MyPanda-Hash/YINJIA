SET NOCOUNT ON;
SELECT 'STATUS' AS 段, panel_code, doc_no, canceled, cancel_by, cancel_at, shr, shsj, pending, saved, archived FROM yj_doc_status
WHERE doc_no IN ('IJ-2026-12-0001','IJ-2026-11-0004','JYSJ-2026-11-0012','JYSJ-2026-12-0001') ORDER BY doc_no;
SELECT 'IJ_HEAD' AS 段, 单据编号, 单据日期, asp_user1, asp_time1, asp_user2, asp_time2, 暂收单号, 批次号, 批次键 FROM qc_insp WHERE 单据编号 IN ('IJ-2026-12-0001','IJ-2026-11-0004');
SELECT 'REC' AS 段, 单据编号, 物料编码, 来料检验单号, 检验结论, asp_user1, asp_time1, asp_user2, asp_time2 FROM qc_insp_rec WHERE 单据编号 IN ('JYSJ-2026-11-0012','JYSJ-2026-12-0001');
SELECT 'LINKS' AS 段, source_panel_code, source_form_no, target_panel_code, target_form_no, link_status, create_time, release_time FROM form_flow_link
WHERE source_form_no IN ('IJ-2026-12-0001','IJ-2026-11-0004','SL-2026-12-0006') OR target_form_no IN ('IJ-2026-12-0001','IJ-2026-11-0004') ORDER BY id;
