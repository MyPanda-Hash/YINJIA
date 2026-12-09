SET NOCOUNT ON;
SELECT c.name FROM sys.columns c WHERE c.object_id = OBJECT_ID('dbo.wo_pick_doc') ORDER BY c.column_id;
GO
SELECT c.name FROM sys.columns c WHERE c.object_id = OBJECT_ID('dbo.wo_pick_line') ORDER BY c.column_id;
