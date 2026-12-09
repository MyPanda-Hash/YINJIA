SET NOCOUNT ON;
SELECT scope,ref_key,locale,text FROM yj_translation WHERE ref_key=N'理论最高灌料重量g' ORDER BY locale;
GO
SELECT scope,ref_key,locale,text FROM yj_translation WHERE ref_key=N'超额数量%' ORDER BY locale;
GO
SELECT panel_code,label,label_en FROM yj_field WHERE label=N'理论最高灌料重量g';
GO
