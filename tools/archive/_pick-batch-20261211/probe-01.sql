SELECT c.name AS col, t.name AS typ, c.max_length, c.is_nullable, dc.definition AS def
FROM sys.columns c
JOIN sys.types t ON t.user_type_id = c.user_type_id
LEFT JOIN sys.default_constraints dc ON dc.object_id = c.default_object_id
WHERE c.object_id = OBJECT_ID('dbo.wo_pick_doc') ORDER BY c.column_id;

SELECT c.name AS col, t.name AS typ, c.max_length, c.is_nullable, dc.definition AS def
FROM sys.columns c
JOIN sys.types t ON t.user_type_id = c.user_type_id
LEFT JOIN sys.default_constraints dc ON dc.object_id = c.default_object_id
WHERE c.object_id = OBJECT_ID('dbo.wo_pick_line') ORDER BY c.column_id;

SELECT i.name AS idx, i.is_unique, i.has_filter, i.filter_definition,
       STUFF((SELECT ',' + c.name FROM sys.index_columns ic
              JOIN sys.columns c ON c.object_id = ic.object_id AND c.column_id = ic.column_id
              WHERE ic.object_id = i.object_id AND ic.index_id = i.index_id AND ic.is_included_column = 0
              ORDER BY ic.key_ordinal FOR XML PATH('')), 1, 1, '') AS cols
FROM sys.indexes i WHERE i.object_id = OBJECT_ID('dbo.wo_pick_doc') AND i.name IS NOT NULL;

SELECT CASE WHEN OBJECT_ID('dbo.wo_pick_round','U') IS NULL THEN 'NO_ROUND' ELSE 'HAS_ROUND' END AS round_tbl;

SELECT CASE WHEN OBJECT_ID('dbo.wo_pick_return','U') IS NULL THEN 'NO_RET' ELSE 'HAS_RET' END AS ret_tbl;

SELECT 领料类型, COUNT(*) AS n FROM dbo.wo_pick_doc GROUP BY 领料类型;

SELECT COUNT(*) AS null_prodqty FROM dbo.wo_pick_doc;
