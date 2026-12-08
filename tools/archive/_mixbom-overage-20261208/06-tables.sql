SET NOCOUNT ON;
SELECT name FROM sys.tables WHERE name LIKE 'rd_mold%' ORDER BY name;
GO
SELECT name FROM sys.tables WHERE name LIKE 'rd_x_sinter%' ORDER BY name;
GO
