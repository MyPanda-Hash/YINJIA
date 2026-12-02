SET NOCOUNT ON;
SELECT TOP 8 o.[单据编号] AS po, ISNULL(s.shr,'(未审)') AS shr, COUNT(l.id) AS labels, MAX(h.[批次号]) AS batch,
       MAX(CONVERT(varchar(10), h.[单据日期], 120)) AS printDay
  FROM bd_pu_order o
  JOIN bd_pu_label h ON h.[采购订单号] = o.[单据编号] AND ISNULL(h.asp_cancel,'N') <> 'Y'
  JOIN bl_pu_label l ON l.[单据编号] = h.[单据编号] AND ISNULL(l.asp_cancel,'N') <> 'Y' AND ISNULL(l.[补登],'N') <> 'Y'
  LEFT JOIN yj_doc_status s ON s.doc_no = o.[单据编号] AND s.panel_code = 'PU_ORDER'
 WHERE ISNULL(o.asp_cancel,'N') <> 'Y'
 GROUP BY o.[单据编号], ISNULL(s.shr,'(未审)')
 ORDER BY o.[单据编号] DESC;
