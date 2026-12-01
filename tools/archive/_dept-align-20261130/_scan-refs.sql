SET NOCOUNT ON;
IF OBJECT_ID('tempdb..#hit') IS NOT NULL DROP TABLE #hit;
CREATE TABLE #hit (tbl sysname, col sysname, n int);
DECLARE @sql nvarchar(max) = N'';
DECLARE @vals nvarchar(max) = N'''D01'',''D02'',''D03'',''D04'',''D05'',''D06'',''D07'',''D08'',''D09'',''D10'',''总经办'',''销售一部'',''销售二部'',''国际部'',''1#车间'',''熔铸车间'',''轧制车间'',''2#车间'',''3#车间'',''精整车间'',''测试车间'',''质检部'',''仓储部''';
SELECT @sql = @sql + N'INSERT INTO #hit SELECT N''' + REPLACE(t.name, '''', '''''') + N''', N''' + REPLACE(c.name, '''', '''''') + N''', COUNT(*) FROM [' + t.name + N'] WHERE [' + c.name + N'] IN (' + @vals + N');' + CHAR(10)
FROM sys.columns c
JOIN sys.tables t ON t.object_id = c.object_id
JOIN sys.types ty ON ty.user_type_id = c.user_type_id
WHERE ty.name IN ('nvarchar','varchar','nchar','char')
  AND t.name <> 'bs_dept'
  AND (c.name LIKE '%部门%' OR c.name LIKE '%dept%' OR c.name LIKE '%Dept%');
EXEC sp_executesql @sql;
SELECT tbl, col, n FROM #hit WHERE n > 0 ORDER BY n DESC, tbl, col;
