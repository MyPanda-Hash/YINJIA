SET NOCOUNT ON;
SELECT DB_NAME() AS 库;
SELECT TOP 3 存货编码, 存货名称, 规格型号, 来料检验 FROM dbo.bs_inv WHERE ISNULL(asp_cancel,N'N')<>N'Y' ORDER BY id DESC;
SELECT TOP 3 单据编号, 单据日期, 单据状态 FROM dbo.qc_insp ORDER BY id DESC;
SELECT COUNT(*) AS 已有同号 FROM dbo.qc_insp WHERE 单据编号 = N'IJ-2026-99-0001';
