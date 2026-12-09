SET NOCOUNT ON;
SELECT TOP 10 pl_no, pl_xc, dm, mc, pl_sl FROM dbo.plang WHERE pl_no LIKE N'GD-2026-12%' ORDER BY pl_no;
GO
SELECT COUNT(*) AS 总行数 FROM dbo.plang;
GO
SELECT TOP 10 pl_no, MAX(pl_xc) AS 行数 FROM dbo.plang GROUP BY pl_no ORDER BY pl_no DESC;
GO
SELECT COUNT(*) AS mix_rows, COUNT(DISTINCT 单据编号) AS mix_docs FROM dbo.bs_mix_bom;
