SET NOCOUNT ON;
SELECT N'TEST HSDZ_MES_TEST' AS 库,
       (SELECT COUNT(*) FROM dbo.sl_recv WHERE 单据编号=N'SL-2026-99-0001') AS 暂收,
       (SELECT COUNT(*) FROM dbo.qc_insp WHERE 单据编号=N'IJ-2026-99-0002') AS 检验,
       (SELECT COUNT(*) FROM dbo.qc_insp_detail WHERE 单据编号=N'IJ-2026-99-0002' AND ISNULL(asp_cancel,N'N')<>N'Y') AS 检验有效行,
       (SELECT COUNT(*) FROM dbo.bd_purchase_in WHERE 单据编号=N'PI-2026-99-0003') AS 入库,
       (SELECT COUNT(*) FROM dbo.yj_doc_status WHERE doc_no IN (N'SL-2026-99-0001',N'IJ-2026-99-0002',N'PI-2026-99-0003') AND ISNULL(canceled,N'N')=N'Y') AS 已作废状态行,
       (SELECT COUNT(*) FROM dbo.yj_usage_log WHERE doc_no IN (N'SL-2026-99-0001',N'IJ-2026-99-0002',N'PI-2026-99-0003')) AS 日志;
