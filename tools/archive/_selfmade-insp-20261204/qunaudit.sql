SET NOCOUNT ON;
SELECT 单据编号, ISNULL(入库单号,N'(null)') AS 入库单号, ISNULL(不合格品处理单号,N'(null)') AS 处理单号 FROM qc_self_insp_rec WHERE 单据编号=N'ZZJY-2026-12-0001';
SELECT 单据编号, ISNULL(asp_cancel,'N') AS asp_cancel FROM bd_finish_in WHERE 单据编号=N'FI-2026-12-0001';
SELECT 单据编号, ISNULL(asp_cancel,'N') AS asp_cancel FROM qc_bhz WHERE 单据编号=N'BHZ-2026-12-0001';
SELECT doc_no, canceled FROM yj_doc_status WHERE panel_code IN (N'FINISH_IN',N'QC_BHZ') AND doc_no IN (N'FI-2026-12-0001',N'BHZ-2026-12-0001');
SELECT target_panel_code, target_form_no, link_status FROM form_flow_link WHERE source_form_no=N'ZZJY-2026-12-0001';
