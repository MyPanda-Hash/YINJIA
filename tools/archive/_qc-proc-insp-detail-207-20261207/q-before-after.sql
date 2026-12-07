SELECT N'PROC' AS panel,
       (SELECT COUNT(*) FROM dbo.v_qc_proc_insp_detail) AS view_rows,
       (SELECT COUNT(DISTINCT [单据编号]) FROM dbo.v_qc_proc_insp_detail) AS docs,
       (SELECT COUNT(*) FROM (SELECT [单据编号] FROM dbo.v_qc_proc_insp_detail GROUP BY [单据编号] HAVING COUNT(*) > 1) z) AS multi_row_docs,
       (SELECT COUNT(*) FROM yj_field WHERE panel_code = N'QC_PROC_INSP_DETAIL') AS field_rows,
       (SELECT COUNT(*) FROM yj_field WHERE panel_code = N'QC_PROC_INSP_DETAIL' AND col_name IN (N'检验项目',N'检验要求',N'检验方法',N'实测数值',N'结果判断',N'检验员',N'检验数量',N'总结论')) AS old_fields
UNION ALL
SELECT N'ASM',
       (SELECT COUNT(*) FROM dbo.v_qc_asm_insp_detail),
       (SELECT COUNT(DISTINCT [单据编号]) FROM dbo.v_qc_asm_insp_detail),
       (SELECT COUNT(*) FROM (SELECT [单据编号] FROM dbo.v_qc_asm_insp_detail GROUP BY [单据编号] HAVING COUNT(*) > 1) z),
       (SELECT COUNT(*) FROM yj_field WHERE panel_code = N'QC_ASM_INSP_DETAIL'),
       (SELECT COUNT(*) FROM yj_field WHERE panel_code = N'QC_ASM_INSP_DETAIL' AND col_name IN (N'检验项目',N'检验要求',N'检验方法',N'实测数值',N'结果判断',N'检验员',N'检验数量',N'总结论'));
