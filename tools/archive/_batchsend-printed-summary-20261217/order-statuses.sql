SET NOCOUNT ON;
SELECT o.[单据状态] AS st, COUNT(*) AS n
FROM bd_pu_order o
WHERE ISNULL(o.asp_cancel, 'N') <> 'Y'
GROUP BY o.[单据状态];
SELECT TOP 10 o.[单据编号] AS order_no, o.[单据状态] AS st, l.id AS line_id, l.[行号] AS line_no,
       l.[物料编码] AS item_code, l.[数量] AS qty, l.[行已执行数量] AS done_qty, l.[行未执行数量] AS un_qty
FROM bd_pu_order o JOIN bl_pu_order l ON l.[单据编号] = o.[单据编号]
WHERE ISNULL(o.asp_cancel, 'N') <> 'Y' AND o.[单据状态] = N'已审核'
ORDER BY o.[单据日期] DESC;
