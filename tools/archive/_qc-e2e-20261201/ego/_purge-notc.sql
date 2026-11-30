-- 本地测试账套:清理「特采下线」验证期的三条链路造数
SET NOCOUNT ON;
IF DB_NAME() <> N'HSDZ_MES_TEST' RAISERROR(N'只允许在测试账套执行', 16, 1);
DECLARE @d TABLE (no nvarchar(64) PRIMARY KEY);
INSERT INTO @d(no) VALUES
  (N'PO-2026-11-0033'),(N'SL-2026-11-0023'),(N'IJ-2026-11-0035'),(N'JYSJ-2026-11-0044'),(N'JYSJ-2026-11-0045'),
  (N'TCI-2026-11-0018'),(N'TH-2026-11-0025'),(N'PI-2026-11-0040'),
  (N'PO-2026-11-0034'),(N'SL-2026-11-0024'),(N'IJ-2026-11-0036'),(N'JYSJ-2026-11-0046'),(N'PI-2026-11-0041'),
  (N'PO-2026-11-0035'),(N'SL-2026-11-0025'),(N'IJ-2026-11-0037'),(N'JYSJ-2026-11-0047'),(N'JYSJ-2026-11-0048'),
  (N'TCI-2026-11-0019'),(N'TH-2026-11-0026'),(N'PI-2026-11-0042');
DELETE f FROM dbo.form_flow_link f WHERE f.source_form_no IN (SELECT no FROM @d) OR f.target_form_no IN (SELECT no FROM @d);
DELETE a FROM dbo.yj_form_approval a WHERE a.form_no IN (SELECT no FROM @d);
DELETE s FROM dbo.yj_doc_status s WHERE s.doc_no IN (SELECT no FROM @d);
DELETE x FROM dbo.bl_purchase_in x WHERE x.单据编号 IN (SELECT no FROM @d);
DELETE x FROM dbo.bd_purchase_in x WHERE x.单据编号 IN (SELECT no FROM @d);
DELETE x FROM dbo.qc_return_detail x WHERE x.单据编号 IN (SELECT no FROM @d);
DELETE x FROM dbo.qc_return x WHERE x.单据编号 IN (SELECT no FROM @d);
DELETE x FROM dbo.qc_tc_in x WHERE x.单据编号 IN (SELECT no FROM @d);
DELETE x FROM dbo.qc_insp_rec x WHERE x.单据编号 IN (SELECT no FROM @d);
DELETE x FROM dbo.qc_insp_detail x WHERE x.单据编号 IN (SELECT no FROM @d);
DELETE x FROM dbo.qc_insp x WHERE x.单据编号 IN (SELECT no FROM @d);
DELETE x FROM dbo.sl_recv_detail x WHERE x.单据编号 IN (SELECT no FROM @d);
DELETE x FROM dbo.sl_recv x WHERE x.单据编号 IN (SELECT no FROM @d);
DELETE x FROM dbo.bl_pu_order x WHERE x.单据编号 IN (SELECT no FROM @d);
DELETE x FROM dbo.bd_pu_order x WHERE x.单据编号 IN (SELECT no FROM @d);
DELETE FROM dbo.kucun WHERE wzdm = N'YJ-XH-002' AND lot_no IN (N'20261129', N'20261130') AND ISNULL(yl, 0) = 0;
DELETE FROM dbo.qc_catalog_detail WHERE 批次号 IN (N'20261129', N'20261130') AND 物料编码 = N'YJ-XH-002';
SELECT N'剩余 sl_recv=' + CAST(COUNT(*) AS nvarchar) FROM dbo.sl_recv WHERE 单据编号 IN (SELECT no FROM @d);
SELECT N'剩余 qc_insp_rec=' + CAST(COUNT(*) AS nvarchar) FROM dbo.qc_insp_rec WHERE 单据编号 IN (SELECT no FROM @d);
