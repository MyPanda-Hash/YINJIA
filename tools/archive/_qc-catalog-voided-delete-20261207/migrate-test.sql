/* 验证清理脚本的两个边界(2026-12-07)
 *
 * MIG1: 检验单已作废、报告还活着 -> 脚本不应清(目录行仍有待检业务)
 * MIG2: 两张都已作废           -> 脚本应清
 *
 * 步骤:
 *   1) 跑本脚本;
 *   2) 跑 tools/migrate-qc-catalog-clean-voided-20261207.sql(或 DbSync run);
 *   3) 跑 migrate-test-verify.sql:期望 MIG1 cancel=N、MIG2 cancel=Y / asp_user2=migration;
 *   4) 第三步脚本末尾会删掉这批测试数据。
 */
SET NOCOUNT ON;
DELETE FROM qc_catalog_detail WHERE 物料编码 LIKE 'TEST-CATDEL-MIG%';
DELETE FROM qc_insp_rec WHERE 单据编号 LIKE 'TEST-JYSJ-MIG%';
DELETE FROM qc_insp WHERE 单据编号 LIKE 'TEST-IJ-MIG%';
DELETE FROM yj_doc_status WHERE doc_no LIKE 'TEST-IJ-MIG%' OR doc_no LIKE 'TEST-JYSJ-MIG%';
GO
-- MIG1: 检验单已作废、报告还活着
INSERT INTO qc_insp (单据编号, 单据日期, 单据状态, asp_user1, asp_time1)
VALUES ('TEST-IJ-MIG-01', '2026-12-07', '草稿', 'test', GETDATE());
INSERT INTO qc_insp_rec (单据编号, 单据日期, 物料名称, 物料编码, 来料检验单号, asp_user1, asp_time1)
VALUES ('TEST-JYSJ-MIG-01', '2026-12-07', '测试MIG1', 'TEST-CATDEL-MIG1', 'TEST-IJ-MIG-01', 'test', GETDATE());
INSERT INTO yj_doc_status (panel_code, doc_no, canceled, cancel_by, cancel_at, saved, update_at)
VALUES ('QC_INSP', 'TEST-IJ-MIG-01', 'Y', 'test', GETDATE(), 'Y', GETDATE());
INSERT INTO qc_catalog_detail (单据编号, 物料名称, 物料编码, 批次号, 数量, 检验状态, 检验单号, 检验数据记录单号, asp_user1, asp_time1)
VALUES ('JYML-2026-10-0001', '测试MIG1', 'TEST-CATDEL-MIG1', 'B-M1', '10', '正在检验中',
       'TEST-IJ-MIG-01', 'TEST-JYSJ-MIG-01', 'test', GETDATE());
GO
-- MIG2: 两张都已作废
INSERT INTO qc_insp (单据编号, 单据日期, 单据状态, asp_user1, asp_time1)
VALUES ('TEST-IJ-MIG-02', '2026-12-07', '草稿', 'test', GETDATE());
INSERT INTO qc_insp_rec (单据编号, 单据日期, 物料名称, 物料编码, 来料检验单号, asp_user1, asp_time1)
VALUES ('TEST-JYSJ-MIG-02', '2026-12-07', '测试MIG2', 'TEST-CATDEL-MIG2', 'TEST-IJ-MIG-02', 'test', GETDATE());
INSERT INTO yj_doc_status (panel_code, doc_no, canceled, cancel_by, cancel_at, saved, update_at)
VALUES ('QC_INSP', 'TEST-IJ-MIG-02', 'Y', 'test', GETDATE(), 'Y', GETDATE()),
       ('QC_INSP_REC', 'TEST-JYSJ-MIG-02', 'Y', 'test', GETDATE(), 'Y', GETDATE());
INSERT INTO qc_catalog_detail (单据编号, 物料名称, 物料编码, 批次号, 数量, 检验状态, 检验单号, 检验数据记录单号, asp_user1, asp_time1)
VALUES ('JYML-2026-10-0001', '测试MIG2', 'TEST-CATDEL-MIG2', 'B-M2', '20', '正在检验中',
       'TEST-IJ-MIG-02', 'TEST-JYSJ-MIG-02', 'test', GETDATE());
GO
SELECT id, 物料编码, ISNULL(asp_cancel, 'N') AS cancel
  FROM qc_catalog_detail WHERE 物料编码 LIKE 'TEST-CATDEL-MIG%' ORDER BY id;
GO
