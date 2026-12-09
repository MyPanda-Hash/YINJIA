SET NOCOUNT ON;
SELECT label,col_name,place,seq FROM yj_field WHERE panel_code='RD_X_SINTER' AND place LIKE '%header%' ORDER BY seq;
GO
SELECT c.name FROM sys.columns c WHERE c.object_id=OBJECT_ID('dbo.rd_x_sinter_head') ORDER BY c.column_id;
GO
