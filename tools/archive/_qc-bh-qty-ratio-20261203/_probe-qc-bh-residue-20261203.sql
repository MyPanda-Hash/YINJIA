SELECT 'qc_bhc' AS t, COUNT(*) c FROM qc_bhc WHERE 单据编号 = N'BHC-2026-12-0004'
UNION ALL SELECT 'qc_bhc_cp', COUNT(*) FROM qc_bhc_cp WHERE 单据编号 = N'BHCP-2026-12-0001'
UNION ALL SELECT 'yj_doc_status', COUNT(*) FROM yj_doc_status WHERE doc_no IN (N'BHC-2026-12-0004', N'BHCP-2026-12-0001')
UNION ALL SELECT 'yj_usage_log', COUNT(*) FROM yj_usage_log WHERE doc_no IN (N'BHC-2026-12-0004', N'BHCP-2026-12-0001')
UNION ALL SELECT 'qc_bhc_total', COUNT(*) FROM qc_bhc
UNION ALL SELECT 'qc_bhc_cp_total', COUNT(*) FROM qc_bhc_cp;
