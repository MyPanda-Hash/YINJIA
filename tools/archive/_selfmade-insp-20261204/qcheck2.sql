SET NOCOUNT ON;
SELECT label, LEFT(ISNULL(dict_sql,N''),120) AS dict_sql FROM yj_field WHERE panel_code=N'QC_SELF_INSP_REC' AND label IN (N'检验项',N'检验结论',N'处理意见',N'单项判定');
SELECT name FROM sys.tables WHERE name IN ('qc_self_insp_rec','qc_self_insp_rec_detail');
SELECT COUNT(*) AS role_rows FROM yj_role_panel WHERE panel_code=N'QC_SELF_INSP_REC';
