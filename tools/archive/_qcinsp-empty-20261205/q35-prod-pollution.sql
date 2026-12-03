SET NOCOUNT ON;
SELECT N'PROD 头部' AS k, 'qc_insp' AS 表, 单据编号, 单据日期, 单据状态, asp_user1, asp_time1 FROM dbo.qc_insp WHERE 单据编号=N'IJ-2026-99-0002'
UNION ALL SELECT N'PROD 明细', 'qc_insp_detail', 单据编号, NULL, CAST(id AS nvarchar(20)), 物料编码, asp_time1 FROM dbo.qc_insp_detail WHERE 单据编号=N'IJ-2026-99-0002'
UNION ALL SELECT N'PROD 状态', 'yj_doc_status', panel_code + '/' + doc_no, NULL, canceled, cancel_by, NULL FROM dbo.yj_doc_status WHERE doc_no IN (N'SL-2026-99-0001',N'IJ-2026-99-0002',N'PI-2026-99-0003')
UNION ALL SELECT N'PROD 日志', 'yj_usage_log', panel_name, action_name, doc_no, user_name, NULL FROM dbo.yj_usage_log WHERE doc_no IN (N'SL-2026-99-0001',N'IJ-2026-99-0002',N'PI-2026-99-0003');
