-- 本地测试账套(HSDZ_MES_TEST)清理本轮所有造数单据(物理删除,仅测试库)
-- 2026-12-01 造数:PO-2026-11-0021..0028 / SL-0011..0018 / IJ-0023..0030 /
--   JYSJ-0023,0025,0027,0029,0031,0033,0035,0036 / TCI-0008..0014 / TH-0016..0021 / PI-0025..0034
SET NOCOUNT ON;
IF DB_NAME() <> N'HSDZ_MES_TEST'
    RAISERROR(N'只允许在测试账套执行', 16, 1);

DECLARE @sl TABLE (no nvarchar(64) PRIMARY KEY);
INSERT INTO @sl(no) VALUES (N'SL-2026-11-0011'),(N'SL-2026-11-0012'),(N'SL-2026-11-0013'),(N'SL-2026-11-0014'),
  (N'SL-2026-11-0015'),(N'SL-2026-11-0016'),(N'SL-2026-11-0017'),(N'SL-2026-11-0018');
DECLARE @ij TABLE (no nvarchar(64) PRIMARY KEY);
INSERT INTO @ij(no) VALUES (N'IJ-2026-11-0023'),(N'IJ-2026-11-0024'),(N'IJ-2026-11-0025'),(N'IJ-2026-11-0026'),
  (N'IJ-2026-11-0027'),(N'IJ-2026-11-0028'),(N'IJ-2026-11-0029'),(N'IJ-2026-11-0030');
DECLARE @jysj TABLE (no nvarchar(64) PRIMARY KEY);
INSERT INTO @jysj(no) VALUES (N'JYSJ-2026-11-0023'),(N'JYSJ-2026-11-0025'),(N'JYSJ-2026-11-0027'),(N'JYSJ-2026-11-0029'),
  (N'JYSJ-2026-11-0031'),(N'JYSJ-2026-11-0033'),(N'JYSJ-2026-11-0035'),(N'JYSJ-2026-11-0036');
DECLARE @tc TABLE (no nvarchar(64) PRIMARY KEY);
INSERT INTO @tc(no) VALUES (N'TCI-2026-11-0008'),(N'TCI-2026-11-0009'),(N'TCI-2026-11-0010'),(N'TCI-2026-11-0011'),
  (N'TCI-2026-11-0012'),(N'TCI-2026-11-0013'),(N'TCI-2026-11-0014');
DECLARE @th TABLE (no nvarchar(64) PRIMARY KEY);
INSERT INTO @th(no) VALUES (N'TH-2026-11-0016'),(N'TH-2026-11-0017'),(N'TH-2026-11-0018'),(N'TH-2026-11-0019'),
  (N'TH-2026-11-0020'),(N'TH-2026-11-0021');
DECLARE @pi TABLE (no nvarchar(64) PRIMARY KEY);
INSERT INTO @pi(no) VALUES (N'PI-2026-11-0025'),(N'PI-2026-11-0026'),(N'PI-2026-11-0027'),(N'PI-2026-11-0028'),
  (N'PI-2026-11-0029'),(N'PI-2026-11-0030'),(N'PI-2026-11-0031'),(N'PI-2026-11-0032'),(N'PI-2026-11-0033'),(N'PI-2026-11-0034');
DECLARE @po TABLE (no nvarchar(64) PRIMARY KEY);
INSERT INTO @po(no) VALUES (N'PO-2026-11-0021'),(N'PO-2026-11-0022'),(N'PO-2026-11-0023'),(N'PO-2026-11-0024'),
  (N'PO-2026-11-0025'),(N'PO-2026-11-0026'),(N'PO-2026-11-0027'),(N'PO-2026-11-0028');

/* 链路 + 审批留痕 + 状态 */
DELETE f FROM dbo.form_flow_link f
 WHERE f.source_form_no IN (SELECT no FROM @sl UNION SELECT no FROM @ij UNION SELECT no FROM @jysj
                            UNION SELECT no FROM @tc UNION SELECT no FROM @th UNION SELECT no FROM @pi UNION SELECT no FROM @po)
    OR f.target_form_no IN (SELECT no FROM @sl UNION SELECT no FROM @ij UNION SELECT no FROM @jysj
                            UNION SELECT no FROM @tc UNION SELECT no FROM @th UNION SELECT no FROM @pi UNION SELECT no FROM @po);
DELETE a FROM dbo.yj_form_approval a
 WHERE a.form_no IN (SELECT no FROM @sl UNION SELECT no FROM @ij UNION SELECT no FROM @jysj
                     UNION SELECT no FROM @tc UNION SELECT no FROM @th UNION SELECT no FROM @pi UNION SELECT no FROM @po);
DELETE s FROM dbo.yj_doc_status s
 WHERE s.doc_no IN (SELECT no FROM @sl UNION SELECT no FROM @ij UNION SELECT no FROM @jysj
                    UNION SELECT no FROM @tc UNION SELECT no FROM @th UNION SELECT no FROM @pi UNION SELECT no FROM @po);

/* 明细 + 单据头 */
DELETE d FROM dbo.bl_purchase_in d WHERE d.单据编号 IN (SELECT no FROM @pi);
DELETE h FROM dbo.bd_purchase_in h WHERE h.单据编号 IN (SELECT no FROM @pi);
DELETE d FROM dbo.qc_return_detail d WHERE d.单据编号 IN (SELECT no FROM @th);
DELETE h FROM dbo.qc_return h WHERE h.单据编号 IN (SELECT no FROM @th);
DELETE h FROM dbo.qc_tc_in h WHERE h.单据编号 IN (SELECT no FROM @tc);
DELETE h FROM dbo.qc_insp_rec h WHERE h.单据编号 IN (SELECT no FROM @jysj);
DELETE d FROM dbo.qc_insp_detail d WHERE d.单据编号 IN (SELECT no FROM @ij);
DELETE h FROM dbo.qc_insp h WHERE h.单据编号 IN (SELECT no FROM @ij);
DELETE d FROM dbo.sl_recv_detail d WHERE d.单据编号 IN (SELECT no FROM @sl);
DELETE h FROM dbo.sl_recv h WHERE h.单据编号 IN (SELECT no FROM @sl);
DELETE d FROM dbo.bl_pu_order d WHERE d.单据编号 IN (SELECT no FROM @po);
DELETE h FROM dbo.bd_pu_order h WHERE h.单据编号 IN (SELECT no FROM @po);

/* 库存零行 + 待检验目录行(本次批次 20261129) */
DELETE FROM dbo.kucun WHERE wzdm = N'YJ-XH-002' AND lot_no = N'20261129' AND ISNULL(yl, 0) = 0;
DELETE FROM dbo.qc_catalog_detail WHERE 批次号 = N'20261129' AND 物料编码 = N'YJ-XH-002';

SELECT N'剩余 sl_recv(本轮单号)=' + CAST(COUNT(*) AS nvarchar) FROM dbo.sl_recv WHERE 单据编号 IN (SELECT no FROM @sl);
SELECT N'剩余 qc_insp(本轮单号)=' + CAST(COUNT(*) AS nvarchar) FROM dbo.qc_insp WHERE 单据编号 IN (SELECT no FROM @ij);
SELECT N'剩余 qc_tc_in(本轮单号)=' + CAST(COUNT(*) AS nvarchar) FROM dbo.qc_tc_in WHERE 单据编号 IN (SELECT no FROM @tc);
SELECT N'剩余 qc_return(本轮单号)=' + CAST(COUNT(*) AS nvarchar) FROM dbo.qc_return WHERE 单据编号 IN (SELECT no FROM @th);
