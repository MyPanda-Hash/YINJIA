SELECT h.单据编号, h.申请人, h.编制人, h.不合格品比例, s.pending, s.pending_by, ISNULL(s.canceled,'N') AS canceled, ISNULL(s.shr,'') AS shr
FROM qc_tc_in h LEFT JOIN yj_doc_status s ON s.panel_code='QC_TC_IN' AND s.doc_no=h.单据编号
WHERE h.单据编号='TCI-2026-12-0001'
