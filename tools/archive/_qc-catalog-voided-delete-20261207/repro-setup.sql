/* 复现「两张挂靠单据已作废、待检验目录行却删不掉」(2026-12-07 用户报障)
 *
 * 口径与现场一致:
 *   · 作废只写 yj_doc_status.canceled='Y',qc_insp / qc_insp_rec 的 asp_cancel 仍为 'N';
 *   · 目录行仍是「正在检验中」,并指向这两张单。
 *
 * ⚠ 这是造数脚本(测试号前缀 TEST-),跑完请执行 cleanup.sql。
 *   连接:HSDZ_MES(开发机),命令见本目录 README.md。
 */
SET NOCOUNT ON;
-- 清理上次残留
DELETE FROM qc_catalog_detail WHERE 物料编码 LIKE 'TEST-CATDEL-%';
DELETE FROM qc_insp_rec WHERE 单据编号 LIKE 'TEST-JYSJ-CATDEL-%';
DELETE FROM qc_insp WHERE 单据编号 LIKE 'TEST-IJ-CATDEL-%';
DELETE FROM yj_doc_status WHERE doc_no LIKE 'TEST-IJ-CATDEL-%' OR doc_no LIKE 'TEST-JYSJ-CATDEL-%';
GO

-- A) 两张已作废的挂靠单据 + 一行「正在检验中」的目录行(复现现场)
INSERT INTO qc_insp (单据编号, 单据日期, 单据状态, asp_user1, asp_time1)
VALUES ('TEST-IJ-CATDEL-01', '2026-12-07', '草稿', 'test', GETDATE());
INSERT INTO qc_insp_rec (单据编号, 单据日期, 物料名称, 物料编码, 来料检验单号, asp_user1, asp_time1)
VALUES ('TEST-JYSJ-CATDEL-01', '2026-12-07', '测试物料A', 'TEST-CATDEL-01', 'TEST-IJ-CATDEL-01', 'test', GETDATE());
INSERT INTO yj_doc_status (panel_code, doc_no, canceled, cancel_by, cancel_at, saved, update_at)
VALUES ('QC_INSP', 'TEST-IJ-CATDEL-01', 'Y', 'test', GETDATE(), 'Y', GETDATE()),
       ('QC_INSP_REC', 'TEST-JYSJ-CATDEL-01', 'Y', 'test', GETDATE(), 'Y', GETDATE());
INSERT INTO qc_catalog_detail (单据编号, 检测物料类别, 物料名称, 物料编码, 批次号, 数量, 检验状态,
       检验单号, 检验数据记录单号, 计量单位, asp_user1, asp_time1)
VALUES ('JYML-2026-10-0001', '测试类别', '测试物料A', 'TEST-CATDEL-01', 'BATCH-01', '100', '正在检验中',
       'TEST-IJ-CATDEL-01', 'TEST-JYSJ-CATDEL-01', 'kg', 'test', GETDATE());
GO

-- B) 草稿检验单 + 一行挂它的「正在检验中」目录行(验证「作废时自动清理」)
INSERT INTO qc_insp (单据编号, 单据日期, 单据状态, asp_user1, asp_time1)
VALUES ('TEST-IJ-CATDEL-02', '2026-12-07', '草稿', 'test', GETDATE());
INSERT INTO qc_catalog_detail (单据编号, 检测物料类别, 物料名称, 物料编码, 批次号, 数量, 检验状态,
       检验单号, asp_user1, asp_time1)
VALUES ('JYML-2026-10-0001', '测试类别', '测试物料B', 'TEST-CATDEL-02', 'BATCH-02', '200', '正在检验中',
       'TEST-IJ-CATDEL-02', 'test', GETDATE());
GO

-- C1) 检验单/报告都活着:先删报告,目录行应保留;再删检验单后自动清理
INSERT INTO qc_insp (单据编号, 单据日期, 单据状态, asp_user1, asp_time1)
VALUES ('TEST-IJ-CATDEL-03', '2026-12-07', '草稿', 'test', GETDATE());
INSERT INTO qc_insp_rec (单据编号, 单据日期, 物料名称, 物料编码, 来料检验单号, asp_user1, asp_time1)
VALUES ('TEST-JYSJ-CATDEL-03', '2026-12-07', '测试物料C1', 'TEST-CATDEL-03', 'TEST-IJ-CATDEL-03', 'test', GETDATE());
INSERT INTO qc_catalog_detail (单据编号, 检测物料类别, 物料名称, 物料编码, 批次号, 数量, 检验状态,
       检验单号, 检验数据记录单号, 计量单位, asp_user1, asp_time1)
VALUES ('JYML-2026-10-0001', '测试类别', '测试物料C1', 'TEST-CATDEL-03', 'BATCH-03', '300', '正在检验中',
       'TEST-IJ-CATDEL-03', 'TEST-JYSJ-CATDEL-03', 'kg', 'test', GETDATE());
GO

-- C2) 检验单/报告都活着:先删检验单,目录行应保留;再删报告后自动清理
INSERT INTO qc_insp (单据编号, 单据日期, 单据状态, asp_user1, asp_time1)
VALUES ('TEST-IJ-CATDEL-04', '2026-12-07', '草稿', 'test', GETDATE());
INSERT INTO qc_insp_rec (单据编号, 单据日期, 物料名称, 物料编码, 来料检验单号, asp_user1, asp_time1)
VALUES ('TEST-JYSJ-CATDEL-04', '2026-12-07', '测试物料C2', 'TEST-CATDEL-04', 'TEST-IJ-CATDEL-04', 'test', GETDATE());
INSERT INTO qc_catalog_detail (单据编号, 检测物料类别, 物料名称, 物料编码, 批次号, 数量, 检验状态,
       检验单号, 检验数据记录单号, 计量单位, asp_user1, asp_time1)
VALUES ('JYML-2026-10-0001', '测试类别', '测试物料C2', 'TEST-CATDEL-04', 'BATCH-04', '400', '正在检验中',
       'TEST-IJ-CATDEL-04', 'TEST-JYSJ-CATDEL-04', 'kg', 'test', GETDATE());
GO

-- D) 报告已作废、检验单还活着:目录行应保留且删不掉(验证不掩盖流程卡死)
INSERT INTO qc_insp (单据编号, 单据日期, 单据状态, asp_user1, asp_time1)
VALUES ('TEST-IJ-CATDEL-05', '2026-12-07', '草稿', 'test', GETDATE());
INSERT INTO qc_insp_rec (单据编号, 单据日期, 物料名称, 物料编码, 来料检验单号, asp_user1, asp_time1)
VALUES ('TEST-JYSJ-CATDEL-05', '2026-12-07', '测试物料D', 'TEST-CATDEL-05', 'TEST-IJ-CATDEL-05', 'test', GETDATE());
INSERT INTO yj_doc_status (panel_code, doc_no, canceled, cancel_by, cancel_at, saved, update_at)
VALUES ('QC_INSP_REC', 'TEST-JYSJ-CATDEL-05', 'Y', 'test', GETDATE(), 'Y', GETDATE());
INSERT INTO qc_catalog_detail (单据编号, 检测物料类别, 物料名称, 物料编码, 批次号, 数量, 检验状态,
       检验单号, 检验数据记录单号, 计量单位, asp_user1, asp_time1)
VALUES ('JYML-2026-10-0001', '测试类别', '测试物料D', 'TEST-CATDEL-05', 'BATCH-05', '500', '正在检验中',
       'TEST-IJ-CATDEL-05', 'TEST-JYSJ-CATDEL-05', 'kg', 'test', GETDATE());
GO

SELECT id, 物料编码, 检验状态, ISNULL(asp_cancel,'N') AS cancel, 检验单号, 检验数据记录单号
  FROM qc_catalog_detail WHERE 物料编码 LIKE 'TEST-CATDEL-%' ORDER BY id;
GO
