-- 补工单验收造数(测试库 HSDZ_MES_TEST):给 GD-2026-12-0017#1(需求 100)造一张已审核产成品入库 90 ⇒ 缺口 10
DELETE FROM bl_finish_in WHERE 单据编号=N'FI-TEST-REPL-0001';
DELETE FROM bd_finish_in WHERE 单据编号=N'FI-TEST-REPL-0001';
DELETE FROM yj_doc_status WHERE panel_code=N'FINISH_IN' AND doc_no=N'FI-TEST-REPL-0001';

INSERT INTO bd_finish_in (单据日期, 单据编号, 业务类型, 加工单号, 工单行号, 单据状态, 批次号, 备注, asp_user1, asp_time1, asp_cancel)
VALUES (CAST(GETDATE() AS date), N'FI-TEST-REPL-0001', N'产成品入库', N'GD-2026-12-0017', 1, N'已审核', N'20261209', N'补工单验收测试单', N'admin', GETDATE(), N'N');

INSERT INTO bl_finish_in (单据编号, 产品名称, 仓库, 计量单位, 实收数量, 产品编码, 批号, 生产数量, 序号, asp_cancel)
SELECT N'FI-TEST-REPL-0001', mc, N'', jldw, 90, dm, N'20261209', 90, 1, N'N' FROM plang WHERE id=5232;

INSERT INTO yj_doc_status (panel_code, doc_no, shr, shsj, canceled, update_at, saved)
VALUES (N'FINISH_IN', N'FI-TEST-REPL-0001', N'admin', GETDATE(), N'N', GETDATE(), N'Y');

UPDATE plang SET rk_sl=90 WHERE id=5232;
