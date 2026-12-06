SET NOCOUNT ON;
SELECT 'qc_catalog_detail' AS t, name FROM sys.columns WHERE object_id=OBJECT_ID(N'dbo.qc_catalog_detail') ORDER BY column_id;
SELECT 'bs_inv_spec_cols' AS t, name FROM sys.columns WHERE object_id=OBJECT_ID(N'dbo.bs_inv') AND (name LIKE N'%规格%' OR name LIKE N'%型号%');
SELECT 'qc_insp_detail_spec_cols' AS t, name FROM sys.columns WHERE object_id=OBJECT_ID(N'dbo.qc_insp_detail') AND (name LIKE N'%规格%' OR name LIKE N'%型号%');
SELECT 'sl_recv_detail_spec_cols' AS t, name FROM sys.columns WHERE object_id=OBJECT_ID(N'dbo.sl_recv_detail') AND (name LIKE N'%规格%' OR name LIKE N'%型号%');
SELECT 'yj_field_QC_CATALOG' AS t, id, col_name, label, place, seq, visual_order=seq, data_type FROM yj_field WHERE panel_code=N'QC_CATALOG' ORDER BY place, seq;
