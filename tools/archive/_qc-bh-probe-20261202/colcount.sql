SET NOCOUNT ON;
SELECT t.name AS tbl, COUNT(*) AS cols FROM sys.columns c JOIN sys.tables t ON t.object_id=c.object_id
WHERE t.name IN ('qc_bhc','qc_bhc_cp') GROUP BY t.name;
