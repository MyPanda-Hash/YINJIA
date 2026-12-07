SET NOCOUNT ON;
SELECT 'field' AS src, panel_code, label, col_name, place, required, hidden, visible
FROM yj_field WHERE panel_code IN (N'QC_PROC_INSP',N'QC_ASM_INSP') AND col_name IN (N'总结论',N'处理方式',N'检验项目',N'结果判断',N'检验结论',N'处理意见')
ORDER BY panel_code, col_name, place;
SELECT 'col' AS src, t.name AS tbl, c.name AS col
FROM sys.columns c JOIN sys.tables t ON t.object_id=c.object_id
WHERE t.name IN (N'qc_proc_insp_head',N'qc_asm_insp_head') AND c.name IN (N'总结论',N'处理方式',N'检验项目',N'结果判断')
ORDER BY t.name, c.name;
