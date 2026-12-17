SET NOCOUNT ON;
IF NOT EXISTS (SELECT 1 FROM bd_pu_label WHERE [单据编号] = N'MQ-TEST-GRP-20261217-01')
BEGIN
  INSERT INTO bd_pu_label ([单据编号],[单据日期],[采购订单号],[供应商编码],[批次号],[打印人],[打印时间],[打印次数],[asp_user1],[asp_time1],[asp_cancel])
  SELECT N'MQ-TEST-GRP-20261217-01', [单据日期], [采购订单号], [供应商编码], N'20261217-91', N'admin', SYSDATETIME(), 1, N'admin', SYSDATETIME(), 'N'
  FROM bd_pu_label WHERE [单据编号] = N'MQ-2026-11-0001';
END
IF NOT EXISTS (SELECT 1 FROM bl_pu_label WHERE [单据编号] = N'MQ-TEST-GRP-20261217-01')
BEGIN
  INSERT INTO bl_pu_label ([单据编号],[采购订单行号],[采购订单行id],[物料编码],[物料名称],[规格型号],[计量单位],[打印数量],[asp_user1],[asp_time1],[asp_cancel],[补登])
  SELECT N'MQ-TEST-GRP-20261217-01', [采购订单行号], [采购订单行id], [物料编码], [物料名称], [规格型号], [计量单位], 5000, N'admin', SYSDATETIME(), 'N', 'N'
  FROM bl_pu_label WHERE [单据编号] = N'MQ-2026-11-0001';
END
SELECT h.[单据编号] AS label_no, h.[采购订单号] AS order_no, h.[批次号] AS batch_no, l.[采购订单行号] AS line_no, l.[打印数量] AS qty
FROM bd_pu_label h JOIN bl_pu_label l ON l.[单据编号] = h.[单据编号]
WHERE h.[采购订单号] = N'YJ-20260320-02' AND ISNULL(h.asp_cancel, 'N') <> 'Y'
ORDER BY h.[单据编号];
