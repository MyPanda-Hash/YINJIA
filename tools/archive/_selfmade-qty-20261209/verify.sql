SET NOCOUNT ON;
PRINT '== db ==';
SELECT DB_NAME() AS db;
PRINT '== column ==';
SELECT c.name, t.name AS type, c.precision, c.scale, c.is_nullable, CAST(ep.value AS nvarchar(400)) AS descr
FROM sys.columns c
JOIN sys.types t ON t.user_type_id = c.user_type_id
LEFT JOIN sys.extended_properties ep ON ep.major_id = c.object_id AND ep.minor_id = c.column_id
     AND ep.name = N'MS_Description' AND ep.class = 1
WHERE c.object_id = OBJECT_ID(N'dbo.rd_selfmade_detail') AND c.name = N'数量';
PRINT '== yj_field ==';
SELECT label, col_name, data_type, place, seq, width, editable, required, hidden, visible
FROM yj_field WHERE panel_code = N'RD_SELFMADE' ORDER BY place, seq, id;
PRINT '== translation ==';
SELECT scope, ref_key, locale, text FROM yj_translation
WHERE scope = N'field' AND ref_key = N'数量' AND locale = N'en';
