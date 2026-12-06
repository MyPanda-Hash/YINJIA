SET NOCOUNT ON;
SELECT N'CATALOG_COL' AS k, name, TYPE_NAME(user_type_id) AS ty, max_length FROM sys.columns WHERE object_id=OBJECT_ID(N'dbo.qc_catalog_detail') ORDER BY column_id;
SELECT N'INSP_DETAIL_COL' AS k, name FROM sys.columns WHERE object_id=OBJECT_ID(N'dbo.qc_insp_detail') ORDER BY column_id;
