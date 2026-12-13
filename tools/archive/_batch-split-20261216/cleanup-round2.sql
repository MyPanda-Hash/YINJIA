/* 测试库:清理 2026-12-16 第二轮验证造的数据
   (TEST-BATCH-20261213-03 / -04 两张采购订单 + 它们的材料码打印单 + SL-2026-12-0015 / -0016)。
   只允许测试库。删完自检四项计数应为 0。 */
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
IF DB_NAME() <> N'HSDZ_MES_TEST'
BEGIN
  RAISERROR(N'只允许在测试库 HSDZ_MES_TEST 执行', 16, 1);
  RETURN;
END
SET NOCOUNT ON;

DECLARE @orders TABLE (no NVARCHAR(40) PRIMARY KEY);
INSERT INTO @orders VALUES (N'TEST-BATCH-20261213-03'), (N'TEST-BATCH-20261213-04');

DECLARE @sls TABLE (no NVARCHAR(40) PRIMARY KEY);
INSERT INTO @sls VALUES (N'SL-2026-12-0015'), (N'SL-2026-12-0016');

DELETE FROM dbo.form_flow_link
WHERE target_form_no IN (SELECT no FROM @sls) OR source_form_no IN (SELECT no FROM @orders);
DELETE FROM dbo.yj_doc_batch
WHERE source_form_no IN (SELECT no FROM @orders) OR target_form_no IN (SELECT no FROM @sls);

DELETE FROM dbo.sl_recv_detail WHERE 单据编号 IN (SELECT no FROM @sls);
DELETE FROM dbo.sl_recv WHERE 单据编号 IN (SELECT no FROM @sls);
DELETE FROM dbo.yj_doc_status WHERE doc_no IN (SELECT no FROM @sls);

DELETE FROM dbo.bl_pu_label WHERE 单据编号 IN (SELECT 单据编号 FROM dbo.bd_pu_label WHERE 采购订单号 IN (SELECT no FROM @orders));
DELETE FROM dbo.bd_pu_label WHERE 采购订单号 IN (SELECT no FROM @orders);

DELETE FROM dbo.bl_pu_order WHERE 单据编号 IN (SELECT no FROM @orders);
DELETE FROM dbo.bd_pu_order WHERE 单据编号 IN (SELECT no FROM @orders);
DELETE FROM dbo.yj_doc_status WHERE panel_code = 'PU_ORDER' AND doc_no IN (SELECT no FROM @orders);

SELECT 'order 残留' AS t, COUNT(*) AS n FROM dbo.bd_pu_order WHERE 单据编号 IN (SELECT no FROM @orders)
UNION ALL SELECT 'pu_label 残留', COUNT(*) FROM dbo.bd_pu_label WHERE 采购订单号 IN (SELECT no FROM @orders)
UNION ALL SELECT 'sl 残留', COUNT(*) FROM dbo.sl_recv WHERE 单据编号 IN (SELECT no FROM @sls)
UNION ALL SELECT 'link 残留', COUNT(*) FROM dbo.form_flow_link
  WHERE target_form_no IN (SELECT no FROM @sls) OR source_form_no IN (SELECT no FROM @orders);
