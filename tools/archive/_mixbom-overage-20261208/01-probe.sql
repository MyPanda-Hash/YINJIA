SET NOCOUNT ON;
PRINT '== mix head ==';
SELECT TOP 5 b.[单据编号], b.[产品编号], b.[产品名称], b.[烧结类型], b.[来源单号], b.[版本号], b.[状态], b.[备注]
FROM dbo.bs_mix_bom b WHERE b.[产品编号] LIKE 'B-34-04%' AND ISNULL(b.asp_cancel,'N') <> 'Y';
PRINT '== mix lines ==';
SELECT b.[单据编号], b.[行序], b.[物料种类], b.[物料编号], b.[物料名称], b.[添加比例], b.[单支含量g], b.[设计添加量]
FROM dbo.bs_mix_bom b WHERE b.[产品编号] LIKE 'B-34-04%' AND ISNULL(b.asp_cancel,'N') <> 'Y' ORDER BY b.[行序];
PRINT '== sinter head ==';
SELECT h.[单据编号], h.[产品编号], h.[产品名称], h.[版本号], h.[理论最低灌料重量g], h.[理论灌料中间值g], h.[理论最高灌料重量g], h.[理论水分]
FROM dbo.rd_mold_proc_head h WHERE h.[单据编号] = 'MP-2026-12-0016';
PRINT '== MIX_BOM fields ==';
SELECT panel_code, label, col_name, place, seq, data_type, editable, hidden, visible FROM yj_field WHERE panel_code='MIX_BOM' ORDER BY seq;
PRINT '== RD_MOLD_PROC fields 灌料 ==';
SELECT label, col_name, place, seq FROM yj_field WHERE panel_code='RD_MOLD_PROC' AND label LIKE N'%灌料%' ORDER BY seq;
