-- 清理本轮测试账套造数(TCI-2026-12-0001):head / status / trail,先看各表命中行数
SELECT 'qc_tc_in' AS t, COUNT(*) AS n FROM qc_tc_in WHERE 单据编号='TCI-2026-12-0001'
UNION ALL SELECT 'yj_doc_status', COUNT(*) FROM yj_doc_status WHERE panel_code='QC_TC_IN' AND doc_no='TCI-2026-12-0001'
UNION ALL SELECT 'yj_approval_trail', COUNT(*) FROM yj_approval_trail WHERE panel_code='QC_TC_IN' AND doc_no='TCI-2026-12-0001'
UNION ALL SELECT 'form_flow_link', COUNT(*) FROM form_flow_link WHERE target_form_no='TCI-2026-12-0001' OR source_form_no='TCI-2026-12-0001'
