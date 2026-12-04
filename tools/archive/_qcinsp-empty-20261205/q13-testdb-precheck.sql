SET NOCOUNT ON;
SELECT DB_NAME() AS 库;
SELECT COUNT(*) AS 检验单数 FROM dbo.qc_insp;
SELECT COUNT(*) AS 明细数 FROM dbo.qc_insp_detail;
