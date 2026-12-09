-- 补工单验收数据清理(测试库 HSDZ_MES_TEST)
-- 1) 新补工单 GD-2026-12-0018 的派生数据(台账/首件/功能检验单草稿与状态/留痕)
DELETE FROM yj_doc_status WHERE (panel_code=N'QC_FIRST_INSP' AND doc_no=N'SJ-2026-12-0005')
                            OR (panel_code=N'QC_PROC_INSP' AND doc_no=N'ZC-2026-12-0010');
DELETE FROM qc_first_insp_head WHERE 工单号=N'GD-2026-12-0018';
DELETE FROM qc_proc_insp_head WHERE 工单号=N'GD-2026-12-0018';
DELETE FROM wo_process_line WHERE 工单号=N'GD-2026-12-0018';
DELETE FROM plang WHERE pl_no=N'GD-2026-12-0018';
DELETE FROM yj_usage_log WHERE doc_no=N'GD-2026-12-0018';
-- 2) 原单 GD-2026-12-0017#1 的留痕与状态还原(rk_sl 回到 0、ja 回到 N)
DELETE FROM yj_usage_log WHERE doc_no=N'GD-2026-12-0017' AND created_at >= '2026-12-09';
UPDATE plang SET rk_sl=0, ja=N'N', asp_user2=N'cleanup', asp_time2=GETDATE() WHERE id=5232;
UPDATE plang_pc SET rk_sl=0 WHERE plang_id=5232;
-- 3) 验收造的已审核产成品入库单
DELETE FROM bl_finish_in WHERE 单据编号=N'FI-TEST-REPL-0001';
DELETE FROM bd_finish_in WHERE 单据编号=N'FI-TEST-REPL-0001';
DELETE FROM yj_doc_status WHERE panel_code=N'FINISH_IN' AND doc_no=N'FI-TEST-REPL-0001';
