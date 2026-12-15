-- 仅本地/可抛弃测试账套 HSDZ_MES_TEST 的验证造数清理(2026-12-15 实跑过)
-- 清理对象:MQ-2026-12-0016 / MQ-2026-12-0017(打印材料码)与 SL-2026-12-0017(合单生单)
DELETE FROM bl_pu_label WHERE [单据编号] IN (N'MQ-2026-12-0016', N'MQ-2026-12-0017');
DELETE FROM bd_pu_label WHERE [单据编号] IN (N'MQ-2026-12-0016', N'MQ-2026-12-0017');
DELETE FROM form_flow_link WHERE target_panel_code = 'QC_RECV' AND target_form_no = N'SL-2026-12-0017';
DELETE FROM sl_recv_detail WHERE [单据编号] = N'SL-2026-12-0017';
DELETE FROM sl_recv WHERE [单据编号] = N'SL-2026-12-0017';
DELETE FROM yj_doc_status WHERE panel_code = 'QC_RECV' AND doc_no = N'SL-2026-12-0017';
DELETE FROM yj_doc_batch WHERE target_panel_code = 'QC_RECV' AND target_form_no = N'SL-2026-12-0017';
