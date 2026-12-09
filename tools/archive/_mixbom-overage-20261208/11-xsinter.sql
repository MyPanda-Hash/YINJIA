SET NOCOUNT ON;
SELECT panel_code,label,col_name,place,seq FROM yj_field WHERE panel_code IN ('RD_MOLD_PROC','RD_X_SINTER') AND (label LIKE N'%灌料%' OR label LIKE N'%水分%') ORDER BY panel_code,seq;
GO
SELECT c.name FROM sys.columns c WHERE c.object_id=OBJECT_ID('dbo.rd_x_sinter_head') AND c.name LIKE N'%灌料%';
GO
SELECT TOP 3 [单据编号],[产品编号],[理论最高灌料重量g] FROM dbo.rd_x_sinter_head ORDER BY id DESC;
GO
