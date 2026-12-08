SET NOCOUNT ON;
SELECT c.name FROM sys.columns c WHERE c.object_id = OBJECT_ID('dbo.bs_inv') ORDER BY c.column_id;
GO
SELECT c.name FROM sys.columns c WHERE c.object_id = OBJECT_ID('dbo.rd_mold_proc_head') ORDER BY c.column_id;
