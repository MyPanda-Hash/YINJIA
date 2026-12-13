/* 核对判据 SQL 用的物理列名是否与元数据一致(AGENTS §5①:label ≠ 列名) */
SELECT N'A-RD_INSP_PLAN 字段' AS 段, label, col_name, data_type, place
FROM dbo.yj_field WHERE panel_code = N'RD_INSP_PLAN' AND (label LIKE N'%频率%' OR label LIKE N'%产品%')
ORDER BY label;
GO

SELECT N'B-RD_MOLD_PROC 字段' AS 段, label, col_name, data_type, place
FROM dbo.yj_field WHERE panel_code = N'RD_MOLD_PROC' AND (label LIKE N'%产品%' OR label LIKE N'%编号%')
ORDER BY label;
GO

SELECT N'C-明细表实际列' AS 段, c.name AS 列名, t.name AS 类型
FROM sys.columns c JOIN sys.types t ON t.user_type_id = c.user_type_id
WHERE c.object_id = OBJECT_ID(N'dbo.rd_insp_plan_detail') ORDER BY c.column_id;
GO
