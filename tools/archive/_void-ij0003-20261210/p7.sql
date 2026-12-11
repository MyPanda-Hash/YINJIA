SET NOCOUNT ON;
SELECT 'SL0006' AS 段, s.单据编号, s.asp_user1, s.asp_time1, s.asp_user2, s.asp_time2, st.canceled, st.cancel_by, st.cancel_at
FROM sl_recv s LEFT JOIN yj_doc_status st ON st.panel_code=N'QC_RECV' AND st.doc_no=s.单据编号
WHERE s.单据编号='SL-2026-12-0006';
SELECT 'IJ_SAME_BATCH' AS 段, i.单据编号, i.批次号, i.批次键, i.暂收单号, d.物料编码, d.送检数量, d.合格数量, st.canceled
FROM qc_insp i JOIN qc_insp_detail d ON d.单据编号=i.单据编号
LEFT JOIN yj_doc_status st ON st.panel_code=N'QC_INSP' AND st.doc_no=i.单据编号
WHERE d.物料编码='YJ-YKRS-008' AND i.批次号='20261201';
