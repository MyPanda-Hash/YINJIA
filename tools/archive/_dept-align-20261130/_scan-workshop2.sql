SET NOCOUNT ON;
DECLARE @sql nvarchar(max) = N'';
DECLARE @cnt int = 0;
SELECT @sql = @sql
  + CASE WHEN LEN(@sql) = 0 THEN N'' ELSE N' UNION ALL ' END
  + N'SELECT N''' + t.name + N'.' + c.name + N''' AS col, COUNT(*) AS n FROM [' + t.name + N'] WHERE CAST([' + c.name + N'] AS nvarchar(200)) IN (N''1#车间'',N''2#车间'',N''3#车间'',N''熔铸车间'',N''轧制车间'',N''精整车间'',N''测试车间'',N''质检部'',N''仓储部'',N''总经办'',N''销售一部'',N''销售二部'',N''国际部'',N''D05'',N''D06'',N''D07'')'
FROM sys.columns c JOIN sys.tables t ON t.object_id = c.object_id
WHERE c.name LIKE N'%车间%';
SELECT @sql = N'SELECT col, n FROM (' + @sql + N') x WHERE n > 0';
PRINT N'sql_len=' + CAST(LEN(@sql) AS nvarchar(20));
EXEC sp_executesql @sql;
