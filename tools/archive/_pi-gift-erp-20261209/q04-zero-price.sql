SET NOCOUNT ON;
SELECT CONCAT('Z|', h.单据编号, '|ERP=', ISNULL(h.ERP单号,''), '|已转=', ISNULL(CAST(h.是否已转ERP AS nvarchar(10)),''), '|存货=', ISNULL(l.存货编码,''), '|实收=', ISNULL(CAST(l.实收数量 AS nvarchar(30)),''), '|单价=', ISNULL(CAST(l.单价 AS nvarchar(30)),''), '|源单行号=', ISNULL(CAST(l.源单行号 AS nvarchar(20)),''), '|是否赠品=[', ISNULL(CAST(l.是否赠品 AS nvarchar(20)),''), ']') AS r
FROM bl_purchase_in l JOIN bd_purchase_in h ON h.单据编号 = l.单据编号
WHERE ISNULL(l.单价,0) = 0 AND ISNULL(l.实收数量,0) > 0
ORDER BY h.单据日期 DESC;
