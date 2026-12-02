SET NOCOUNT ON;
SELECT TOP 3 h.[采购订单号] AS po, h.[单据编号] AS doc, h.[批次号] AS batch, l.id AS printLineId, l.[采购订单行id] AS orderLineId, l.[打印数量] AS qty
  FROM bd_pu_label h JOIN bl_pu_label l ON l.[单据编号] = h.[单据编号]
 WHERE ISNULL(h.asp_cancel,'N') <> 'Y' AND ISNULL(l.asp_cancel,'N') <> 'Y' AND ISNULL(l.[补登],'N') <> 'Y'
   AND h.[采购订单号] = N'YJ-20261013-01';
