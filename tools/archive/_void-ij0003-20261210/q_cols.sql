SET NOCOUNT ON;
SELECT 'CAT_DETAIL_COLS' AS 段, c.name AS 列 FROM sys.columns c WHERE c.object_id=OBJECT_ID('qc_catalog_detail') ORDER BY c.column_id;
SELECT 'REC_COLS' AS 段, c.name AS 列 FROM sys.columns c WHERE c.object_id=OBJECT_ID('qc_insp_rec') ORDER BY c.column_id;
