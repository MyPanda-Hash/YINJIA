SET NOCOUNT ON;
DECLARE @orderNo nvarchar(64) = N'YJ-20261012-07';
DECLARE @supplierCode nvarchar(64) = (SELECT TOP 1 [供应商编码] FROM bd_pu_order WHERE [单据编号] = @orderNo);
DECLARE @lineId int = 4836;
DECLARE @lineNo nvarchar(32) = N'1';
DECLARE @itemCode nvarchar(64) = N'YJ-YCYX-054';
DECLARE @itemName nvarchar(128) = N'折叠棉';
DECLARE @spec nvarchar(128) = N'58±0.5*48±0.5*231.8±0.5（120折±10折）';
DECLARE @unit nvarchar(32) = N'支';

IF NOT EXISTS (SELECT 1 FROM bd_pu_label WHERE [单据编号] = N'MQ-TEST-GRP-20261217-02')
BEGIN
  INSERT INTO bd_pu_label ([单据编号],[单据日期],[采购订单号],[供应商编码],[批次号],[打印人],[打印时间],[打印次数],[asp_user1],[asp_time1],[asp_cancel])
  VALUES (N'MQ-TEST-GRP-20261217-02', N'2026-12-17', @orderNo, @supplierCode, N'20261217-95', N'admin', SYSDATETIME(), 1, N'admin', SYSDATETIME(), 'N');
  INSERT INTO bl_pu_label ([单据编号],[采购订单行号],[采购订单行id],[物料编码],[物料名称],[规格型号],[计量单位],[打印数量],[asp_user1],[asp_time1],[asp_cancel],[补登])
  VALUES (N'MQ-TEST-GRP-20261217-02', @lineNo, @lineId, @itemCode, @itemName, @spec, @unit, 1000, N'admin', SYSDATETIME(), 'N', 'N');
END

IF NOT EXISTS (SELECT 1 FROM bd_pu_label WHERE [单据编号] = N'MQ-TEST-GRP-20261217-03')
BEGIN
  INSERT INTO bd_pu_label ([单据编号],[单据日期],[采购订单号],[供应商编码],[批次号],[打印人],[打印时间],[打印次数],[asp_user1],[asp_time1],[asp_cancel])
  VALUES (N'MQ-TEST-GRP-20261217-03', N'2026-12-17', @orderNo, @supplierCode, N'20261217-96', N'admin', SYSDATETIME(), 1, N'admin', SYSDATETIME(), 'N');
  INSERT INTO bl_pu_label ([单据编号],[采购订单行号],[采购订单行id],[物料编码],[物料名称],[规格型号],[计量单位],[打印数量],[asp_user1],[asp_time1],[asp_cancel],[补登])
  VALUES (N'MQ-TEST-GRP-20261217-03', @lineNo, @lineId, @itemCode, @itemName, @spec, @unit, 500, N'admin', SYSDATETIME(), 'N', 'N');
END

SELECT h.[单据编号] AS label_no, h.[采购订单号] AS order_no, h.[批次号] AS batch_no,
       l.[采购订单行号] AS line_no, l.[采购订单行id] AS line_id, l.[物料编码] AS item_code, l.[打印数量] AS qty
FROM bd_pu_label h JOIN bl_pu_label l ON l.[单据编号] = h.[单据编号]
WHERE h.[单据编号] IN (N'MQ-TEST-GRP-20261217-02', N'MQ-TEST-GRP-20261217-03')
ORDER BY h.[单据编号];
