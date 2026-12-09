SET NOCOUNT ON;
SELECT [单据编号],[行序],[物料种类],[物料编号],[物料名称],[添加比例],[单支含量g],[设计添加量]
FROM dbo.bs_mix_bom WHERE [单据编号]='MIX-2026-12-0004' ORDER BY [行序];
GO
SELECT [单据编号],[产品编号],[产品名称],[版本号],[理论最低灌料重量g],[理论灌料中间值g],[理论最高灌料重量g],[理论水分]
FROM dbo.rd_mold_proc_head WHERE [单据编号]='MP-2026-12-0016';
GO
SELECT [单据编号],[行序],[物料种类],[物料编号],[物料名称],[实际添加比例],[单支物料含量],[设计添加量],[表区]
FROM dbo.rd_mold_proc_line WHERE [单据编号]='MP-2026-12-0016' ORDER BY [行序];
GO
SELECT label,col_name,place,seq,data_type,editable FROM yj_field WHERE panel_code='MIX_BOM' ORDER BY seq;
GO
