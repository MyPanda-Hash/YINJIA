SET NOCOUNT ON;
SELECT N'TEST 库' AS k, (SELECT COUNT(*) FROM dbo.qc_insp) AS 检验单总数,
       (SELECT COUNT(*) FROM dbo.qc_insp WHERE 单据编号 LIKE N'%-99-%') AS 残留99号,
       (SELECT COUNT(*) FROM dbo.sl_recv WHERE 单据编号 LIKE N'%-99-%') AS 残留99暂收,
       (SELECT COUNT(*) FROM dbo.bd_purchase_in WHERE 单据编号 LIKE N'%-99-%') AS 残留99入库;
SELECT TOP 3 单据编号, 单据日期, 单据状态 FROM dbo.qc_insp WHERE 单据编号 LIKE N'%-99-%';
