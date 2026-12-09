SET NOCOUNT ON;
SELECT c.name FROM sys.columns c WHERE c.object_id=OBJECT_ID(N'dbo.yj_doc_status');
SELECT c.name FROM sys.columns c WHERE c.object_id=OBJECT_ID(N'dbo.yj_form_approval');
