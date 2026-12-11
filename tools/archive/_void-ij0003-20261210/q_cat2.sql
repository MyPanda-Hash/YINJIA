SET NOCOUNT ON;
SELECT 'PCOLS' AS 段, c.name AS 列 FROM sys.columns c WHERE c.object_id=OBJECT_ID('yj_panel') ORDER BY c.column_id;
SELECT 'FCOLS' AS 段, c.name AS 列 FROM sys.columns c WHERE c.object_id=OBJECT_ID('yj_field') ORDER BY c.column_id;
