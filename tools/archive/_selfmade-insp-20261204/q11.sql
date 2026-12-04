SELECT name FROM sys.tables WHERE name IN (N'qc_self_insp_rec', N'qc_self_insp_rec_detail');
SELECT '--- panel' AS x;
SELECT panel_code, panel_name, head_table, line_table, prefix FROM yj_panel WHERE panel_code=N'QC_SELF_INSP_REC';
SELECT '--- flds' AS x;
SELECT COUNT(*) AS flds FROM yj_field WHERE panel_code=N'QC_SELF_INSP_REC';
SELECT '--- cols' AS x;
SELECT name FROM sys.columns WHERE object_id=OBJECT_ID(N'dbo.qc_self_insp_rec') ORDER BY column_id;
SELECT '--- bhz col' AS x;
SELECT name FROM sys.columns WHERE object_id=OBJECT_ID(N'dbo.qc_bhz') AND name=N'检验数据记录单号';
