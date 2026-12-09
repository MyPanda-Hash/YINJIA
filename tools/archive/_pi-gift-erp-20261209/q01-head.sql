SET NOCOUNT ON;
SELECT CONCAT('HEAD|', 单据编号, '|', CONVERT(nvarchar(30),单据日期,120), '|', 供应商, '|', ISNULL(采购订单号,''), '|已转=', ISNULL(是否已转ERP,''), '|ERP=', ISNULL(ERP单号,''), '|转时=', CONVERT(nvarchar(30),转ERP时间,120)) AS r
FROM bd_purchase_in WHERE 单据编号='PI-2026-12-0134';
