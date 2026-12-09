SET NOCOUNT ON;
SELECT CONCAT('S|', l.单据编号, '|ERP=', ISNULL(h.ERP单号,''), '|存货=', ISNULL(l.存货编码,''), '|实收=', ISNULL(CAST(l.实收数量 AS nvarchar(30)),''), '|单价=', ISNULL(CAST(l.单价 AS nvarchar(30)),''), '|赠品数量=', ISNULL(CAST(l.赠品数量 AS nvarchar(30)),''), '|源单行号=', ISNULL(CAST(l.源单行号 AS nvarchar(20)),'')) AS r
FROM bl_purchase_in l JOIN bd_purchase_in h ON h.单据编号 = l.单据编号
WHERE l.单据编号 IN ('PI-2026-12-0112','PI-2026-12-0071','PI-2026-11-0163','PI-2026-12-0118','PI-2026-12-0086')
  AND ISNULL(l.asp_cancel,'N') <> 'Y'
ORDER BY l.单据编号, l.id;
