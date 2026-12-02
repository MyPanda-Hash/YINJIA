SET NOCOUNT ON;
PRINT '--- 1. columns ---';
SELECT t.name AS tbl, c.name AS col, ty.name AS typ, c.max_length AS maxlen
FROM sys.columns c
JOIN sys.tables t ON t.object_id = c.object_id
JOIN sys.types ty ON ty.user_type_id = c.user_type_id
WHERE t.name IN ('qc_bhc','qc_bhc_cp') AND c.name IN (N'落款责任人', N'处理意见说明')
ORDER BY t.name, c.name;

PRINT '--- 2. extended properties ---';
SELECT t.name AS tbl, c.name AS col, CONVERT(nvarchar(300), p.[value]) AS [desc]
FROM sys.extended_properties p
JOIN sys.tables t ON t.object_id = p.major_id
JOIN sys.columns c ON c.object_id = t.object_id AND c.column_id = p.minor_id
WHERE t.name IN ('qc_bhc','qc_bhc_cp') AND c.name IN (N'落款责任人', N'处理意见说明') AND p.name = N'MS_Description'
ORDER BY t.name, c.name;

PRINT '--- 3. yj_field ---';
SELECT panel_code, col_name, label, data_type, place, seq, width, editable, required, hidden, visible
FROM dbo.yj_field WHERE panel_code IN ('QC_BHC','QC_BHCP') ORDER BY panel_code, seq, id;

PRINT '--- 4. translations ---';
SELECT scope, ref_key, locale, text, source FROM dbo.yj_translation
WHERE scope = 'field' AND ref_key IN (N'落款责任人', N'处理意见说明') ORDER BY ref_key, locale;

PRINT '--- 5. backfill stats ---';
SELECT 'qc_bhc' AS tbl,
       SUM(CASE WHEN ISNULL([责任人],N'')<>N'' THEN 1 ELSE 0 END) AS resp_rows,
       SUM(CASE WHEN ISNULL([落款责任人],N'')<>N'' THEN 1 ELSE 0 END) AS sign_rows,
       COUNT(*) AS total
FROM dbo.qc_bhc
UNION ALL
SELECT 'qc_bhc_cp',
       SUM(CASE WHEN ISNULL([责任人],N'')<>N'' THEN 1 ELSE 0 END),
       SUM(CASE WHEN ISNULL([落款责任人],N'')<>N'' THEN 1 ELSE 0 END),
       COUNT(*)
FROM dbo.qc_bhc_cp;
