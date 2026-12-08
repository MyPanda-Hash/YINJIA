SET NOCOUNT ON;
SELECT TOP 5 存货编码, 存货名称, 计量单位 FROM bs_inv WHERE 计量单位 IN (N'kg',N'g',N'千克') ORDER BY 存货编码;
GO
