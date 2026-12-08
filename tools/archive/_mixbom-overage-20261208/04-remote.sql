SET NOCOUNT ON;
SELECT COUNT(*) AS n FROM dbo.bs_mix_bom;
GO
SELECT TOP 10 [单据编号],[产品编号],[产品名称],[烧结类型],[来源单号],[版本号] FROM dbo.bs_mix_bom ORDER BY id DESC;
GO
