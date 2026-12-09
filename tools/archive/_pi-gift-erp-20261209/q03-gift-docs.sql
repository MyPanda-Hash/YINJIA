SET NOCOUNT ON;
SELECT CONCAT('G|', h.单据编号, '|ERP=', ISNULL(h.ERP单号,''), '|转时=', ISNULL(CONVERT(nvarchar(30),h.转ERP时间,120),''), '|存货=', ISNULL(l.存货编码,''), '|实收=', ISNULL(CAST(l.实收数量 AS nvarchar(30)),''), '|赠品数量=', ISNULL(CAST(l.赠品数量 AS nvarchar(30)),''), '|单价=', ISNULL(CAST(l.单价 AS nvarchar(30)),''), '|源单行号=', ISNULL(CAST(l.源单行号 AS nvarchar(20)),''), '|是否赠品=', ISNULL(CAST(l.是否赠品 AS nvarchar(20)),'')) AS r
FROM bl_purchase_in l JOIN bd_purchase_in h ON h.单据编号 = l.单据编号
WHERE (ISNULL(CAST(l.是否赠品 AS nvarchar(20)),'') = N'是' OR ISNULL(l.赠品数量,0) > 0)
ORDER BY h.转ERP时间 DESC;
