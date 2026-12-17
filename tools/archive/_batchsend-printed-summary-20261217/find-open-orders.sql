SET NOCOUNT ON;
SELECT TOP 30 o.[单据编号] AS order_no, o.[单据日期] AS doc_date, s.shr AS auditor,
       ISNULL(s.erp_close_state, N'') AS close_state,
       (SELECT COUNT(*) FROM bl_pu_order l WHERE l.[单据编号] = o.[单据编号] AND ISNULL(l.asp_cancel, 'N') <> 'Y') AS line_count
FROM bd_pu_order o
JOIN yj_doc_status s ON s.panel_code = N'PU_ORDER' AND s.doc_no = o.[单据编号]
WHERE ISNULL(o.asp_cancel, 'N') <> 'Y'
  AND o.[单据状态] = N'已审核'
  AND ISNULL(s.canceled, 'N') <> 'Y'
  AND ISNULL(s.erp_close_state, N'') NOT IN (N'S', N'H')
ORDER BY o.[单据日期] DESC;
