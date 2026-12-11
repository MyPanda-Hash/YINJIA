SET NOCOUNT ON;
SELECT 'COLS_yj_doc_status' AS 段, c.name AS 列, t.name AS 类型 FROM sys.columns c JOIN sys.types t ON t.user_type_id=c.user_type_id WHERE c.object_id=OBJECT_ID('yj_doc_status') ORDER BY c.column_id;
SELECT 'STATUS' AS 段, * FROM yj_doc_status WHERE doc_no LIKE 'IJ-2026-12-%';
