SET NOCOUNT ON;
SELECT 'COLS' AS 段, c.name AS 列, t.name AS 类型 FROM sys.columns c JOIN sys.types t ON t.user_type_id=c.user_type_id WHERE c.object_id=OBJECT_ID('qc_insp') ORDER BY c.column_id;
SELECT 'HEAD_ROWS' AS 段, * FROM qc_insp WHERE 单据编号 LIKE 'IJ-2026-12-%';
