SET NOCOUNT ON;
SELECT TOP 20 h.[采购订单号] AS orderNo, COUNT(*) AS labelLines, COUNT(DISTINCT l.[采购订单行号]) AS orderLineCount
FROM bl_pu_label l
JOIN bd_pu_label h ON h.[单据编号] = l.[单据编号]
WHERE ISNULL(h.asp_cancel, 'N') <> 'Y'
GROUP BY h.[采购订单号]
HAVING COUNT(*) >= 2
ORDER BY COUNT(*) DESC;
