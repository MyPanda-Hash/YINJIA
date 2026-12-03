SET NOCOUNT ON;
SELECT name FROM sys.tables WHERE name LIKE '%log%' OR name LIKE '%audit%' OR name LIKE '%trace%' ORDER BY name;
