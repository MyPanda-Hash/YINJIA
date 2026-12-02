SET NOCOUNT ON;
SELECT (SELECT COUNT(*) FROM yj_field WHERE panel_code IN (N'QC_BHC',N'QC_BHCP') AND col_name IN (N'落款责任人',N'处理意见说明')) AS fieldRows,
       (SELECT COUNT(*) FROM yj_translation WHERE scope='field' AND ref_key IN (N'落款责任人',N'处理意见说明')) AS transRows,
       (SELECT COUNT(*) FROM sys.columns c JOIN sys.tables t ON t.object_id=c.object_id WHERE t.name IN (N'qc_bhc',N'qc_bhc_cp') AND c.name IN (N'落款责任人',N'处理意见说明')) AS colRows;
