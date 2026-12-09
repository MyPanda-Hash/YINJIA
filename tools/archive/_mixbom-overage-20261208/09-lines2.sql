SET NOCOUNT ON;
SELECT [序号],[表区],[物料种类],[物料编号],[物料名称],[实际添加比例],[单支物料含量],[设计添加量]
FROM dbo.rd_mold_proc_detail WHERE [单据编号]='MP-2026-12-0016' ORDER BY TRY_CAST([序号] AS int);
GO
SELECT [单据编号],[产品编号],[理论最高灌料重量g],[理论灌料中间值g],[理论水分] FROM dbo.rd_mold_proc_head WHERE [产品编号] LIKE 'B-34-04%' ORDER BY id;
GO
