SET NOCOUNT ON;
SELECT TOP 30 h.[单据编号] AS label_no, h.[采购订单号] AS order_no, h.[批次号] AS batch_no,
       l.[采购订单行号] AS line_no, l.[采购订单行id] AS line_id, l.[物料编码] AS item_code,
       l.[打印数量] AS print_qty, l.[补登] AS supplement, s.shr AS auditor,
       CASE WHEN s.doc_no IS NULL THEN N'no-status' ELSE ISNULL(s.canceled, N'N') END AS canceled
FROM bl_pu_label l
JOIN bd_pu_label h ON h.[单据编号] = l.[单据编号]
LEFT JOIN yj_doc_status s ON s.panel_code = N'PU_ORDER' AND s.doc_no = h.[采购订单号]
WHERE ISNULL(h.asp_cancel, 'N') <> 'Y'
ORDER BY h.[单据编号] DESC;
