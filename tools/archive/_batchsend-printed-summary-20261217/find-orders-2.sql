SET NOCOUNT ON;
SELECT h.[采购订单号] AS order_no, l.[采购订单行号] AS line_no, COUNT(*) AS batch_count,
       SUM(l.[打印数量]) AS printed_qty, s.shr AS auditor
FROM bl_pu_label l
JOIN bd_pu_label h ON h.[单据编号] = l.[单据编号]
JOIN yj_doc_status s ON s.panel_code = N'PU_ORDER' AND s.doc_no = h.[采购订单号]
WHERE ISNULL(h.asp_cancel, 'N') <> 'Y'
  AND ISNULL(s.canceled, 'N') <> 'Y'
  AND s.shr IS NOT NULL
GROUP BY h.[采购订单号], l.[采购订单行号], s.shr
HAVING COUNT(*) >= 2
ORDER BY COUNT(*) DESC;
