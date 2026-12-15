-- 测试账套 HSDZ_MES_TEST 上本轮 API 复现所造的三张送料暂收单清理(2026-12-15)
DELETE FROM form_flow_link WHERE target_panel_code='QC_RECV'
  AND target_form_no IN (N'SL-2026-12-0007',N'SL-2026-12-0008',N'SL-2026-12-0009');
DELETE FROM sl_recv_detail WHERE [单据编号] IN (N'SL-2026-12-0007',N'SL-2026-12-0008',N'SL-2026-12-0009');
DELETE FROM sl_recv WHERE [单据编号] IN (N'SL-2026-12-0007',N'SL-2026-12-0008',N'SL-2026-12-0009');
DELETE FROM yj_doc_status WHERE panel_code='QC_RECV'
  AND doc_no IN (N'SL-2026-12-0007',N'SL-2026-12-0008',N'SL-2026-12-0009');
DELETE FROM yj_doc_batch WHERE target_panel_code='QC_RECV'
  AND target_form_no IN (N'SL-2026-12-0007',N'SL-2026-12-0008',N'SL-2026-12-0009');
