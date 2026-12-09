SET NOCOUNT ON;
SELECT name FROM sys.columns WHERE object_id=OBJECT_ID('dbo.bs_mix_bom') AND name IN (N'理论最高灌料重量g',N'超额数量');
GO
SELECT panel_code,label,col_name,place,seq,editable,visible FROM yj_field WHERE panel_code='MIX_BOM' AND col_name IN (N'理论最高灌料重量g',N'超额数量');
GO
SELECT b.单据编号,b.产品编号,b.行序,b.添加比例,b.单支含量g,b.理论最高灌料重量g,b.超额数量 FROM dbo.bs_mix_bom b ORDER BY b.单据编号,b.行序;
GO
SELECT config FROM yj_panel WHERE panel_code='MIX_BOM';
GO
SELECT ref_key,locale,text FROM yj_translation WHERE ref_key IN (N'超额数量%',N'理论最高灌料重量g') ORDER BY ref_key,locale;
GO
