SET NOCOUNT ON;
SELECT 行序,物料编号,添加比例,单支含量g,理论最高灌料重量g,超额数量 FROM dbo.bs_mix_bom WHERE 单据编号=N'ZZ-MIX-OVERAGE-TEST-01' ORDER BY 行序;
GO
