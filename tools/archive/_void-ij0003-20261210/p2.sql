SET NOCOUNT ON;
SELECT 'LINK' AS 段, * FROM form_flow_link WHERE source_form_no IN ('SL-2026-12-0038','IJ-2026-12-0003','SL-2026-12-0039','IJ-2026-12-0004') OR target_form_no IN ('SL-2026-12-0038','IJ-2026-12-0003','SL-2026-12-0039','IJ-2026-12-0004') ORDER BY id;
SELECT 'SL_HEAD' AS 段, id, 单据编号, 单据日期, 单据状态, asp_user1, asp_time1, asp_user2, asp_time2, asp_cancel, 采购订单号, 批次号, 批次键 FROM sl_recv WHERE 单据编号 IN ('SL-2026-12-0038','SL-2026-12-0039');
SELECT 'SL_DETAIL' AS 段, * FROM sl_recv_detail WHERE 单据编号 IN ('SL-2026-12-0038','SL-2026-12-0039') ORDER BY id;
SELECT 'IJ_DETAIL' AS 段, id, 单据编号, 物料编码, 物料名称, 送检数量, 合格数量, 不合格数量, 是否全部入库, 批次号, 入库单号, asp_cancel, asp_user2, asp_time2 FROM qc_insp_detail WHERE 单据编号 IN ('IJ-2026-12-0003','IJ-2026-12-0004') ORDER BY id;
