SET NOCOUNT ON;
SELECT DB_NAME() AS db, panel_code, label, col_name, place, required, hidden, visible, ISNULL(alias,N'') AS alias
FROM yj_field
WHERE panel_code IN (N'QC_PROC_INSP',N'QC_ASM_INSP')
  AND col_name IN (N'总结论',N'处理方式',N'检验项目',N'结果判断')
ORDER BY panel_code, col_name;
