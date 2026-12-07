SELECT name FROM sys.tables WHERE name IN (N'qc_self_insp_rec', N'qc_self_insp_rec_detail');
SELECT '--- panel' AS x;
SELECT panel_code FROM yj_panel WHERE panel_code=N'QC_SELF_INSP_REC';
SELECT '--- cols' AS x;
SELECT name FROM sys.columns WHERE object_id=OBJECT_ID(N'dbo.qc_bhz') AND name=N'检验数据记录单号';
SELECT '--- rd' AS x;
SELECT TOP 3 单据编号, 材料名, 主批次 FROM rd_selfmade_head ORDER BY id DESC;
