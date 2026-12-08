SET NOCOUNT ON;
SELECT DB_NAME() AS db, panel_code, col_name, label, ISNULL(alias,N'') AS alias, place, required, hidden, visible
FROM yj_field
WHERE panel_code IN (N'QC_PROC_INSP',N'QC_ASM_INSP')
  AND col_name IN (N'检验项目',N'结果判断',N'总结论',N'处理方式')
ORDER BY panel_code, col_name;
