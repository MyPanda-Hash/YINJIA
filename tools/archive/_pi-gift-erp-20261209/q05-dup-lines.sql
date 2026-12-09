SET NOCOUNT ON;
SELECT CONCAT('DUP|', l.单据编号, '|ERP=', ISNULL(h.ERP单号,''), '|已转=', ISNULL(CAST(h.是否已转ERP AS nvarchar(10)),''), '|存货=', ISNULL(l.存货编码,''), '|行数=', CAST(c.n AS nvarchar(10))) AS r
FROM bl_purchase_in l
JOIN bd_purchase_in h ON h.单据编号 = l.单据编号
JOIN (SELECT 单据编号, 存货编码, COUNT(*) AS n FROM bl_purchase_in
      WHERE ISNULL(asp_cancel,'N') <> 'Y' GROUP BY 单据编号, 存货编码 HAVING COUNT(*) > 1) c
  ON c.单据编号 = l.单据编号 AND c.存货编码 = l.存货编码
WHERE ISNULL(h.是否已转ERP,'') = N'是' AND ISNULL(l.asp_cancel,'N') <> 'Y'
ORDER BY h.转ERP时间 DESC;
