BEGIN TRAN;
INSERT INTO qc_insp_rec (单据编号, 单据日期, 物料名称, 物料编码, 规格型号, 物料批次, 检验日期, 来料数量, 计量单位, 文件编码, 检验依据, 检验人, 表单审核人, 来料检验单号, asp_user1, asp_time1)
VALUES (N'TEST-QCSPEC-001', N'2026-12-08', N'测试物料', N'TEST-SPEC', N'测试规格X', N'B1', N'2026-12-08', N'1', N'kg', N'YJ-QR-96', N'YJ-Q-30', N'admin', N'冯敏', N'IJ-TEST', N'admin', GETDATE());
SELECT 单据编号, 规格型号 FROM qc_insp_rec WHERE 单据编号=N'TEST-QCSPEC-001';
ROLLBACK;
