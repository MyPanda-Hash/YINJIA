SET NOCOUNT ON;
SELECT COUNT(*) AS n FROM dbo.bs_mix_bom;
GO
SELECT TOP 20 [单据编号],[产品编号],[产品名称],[烧结类型],[来源单号],[版本号] FROM dbo.bs_mix_bom WHERE ISNULL(asp_cancel,'N') <> 'Y' ORDER BY id DESC;
GO
SELECT COUNT(*) AS n FROM dbo.rd_mold_proc_head;
GO
SELECT TOP 5 [单据编号],[产品编号],[产品名称],[理论最高灌料重量g] FROM dbo.rd_mold_proc_head ORDER BY id DESC;
GO
SELECT DB_NAME() AS db;
GO
