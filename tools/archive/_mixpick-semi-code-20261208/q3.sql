SET NOCOUNT ON;
SELECT TOP 20 pl_no, pl_xc, dm, mc, pl_sl FROM dbo.plang ORDER BY id DESC;
SELECT COUNT(*) AS 总行数 FROM dbo.plang;
SELECT TOP 20 pl_no FROM dbo.plang WHERE pl_no LIKE N'GD-2026-12%';
SELECT TOP 20 单据编号, 产品编号 FROM dbo.bs_mix_bom;
SELECT COUNT(*) AS mix_rows FROM dbo.bs_mix_bom;
