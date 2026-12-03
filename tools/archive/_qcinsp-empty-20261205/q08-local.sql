SET NOCOUNT ON;
SELECT DB_NAME() AS 库, (SELECT COUNT(*) FROM dbo.qc_insp) AS 检验单数, (SELECT COUNT(*) FROM dbo.qc_insp_detail) AS 明细行;
SELECT h.单据编号, h.单据日期, (SELECT COUNT(*) FROM dbo.qc_insp_detail d WHERE d.单据编号=h.单据编号 AND ISNULL(d.asp_cancel,N'N')<>N'Y') AS 有效行
FROM dbo.qc_insp h WHERE h.单据编号 IN (N'IJ-2026-11-0005', N'IJ-2026-12-0002');
