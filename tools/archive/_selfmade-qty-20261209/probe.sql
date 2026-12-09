SET NOCOUNT ON;

PRINT '== rd_selfmade_detail columns ==';
SELECT c.column_id, c.name, t.name AS type, c.max_length, c.precision, c.scale, c.is_nullable
FROM sys.columns c JOIN sys.types t ON t.user_type_id = c.user_type_id
WHERE c.object_id = OBJECT_ID(N'dbo.rd_selfmade_detail') ORDER BY c.column_id;

PRINT '== yj_field RD_SELFMADE ==';
SELECT id, label, col_name, data_type, place, seq, width, editable, required, hidden, visible
FROM yj_field WHERE panel_code = N'RD_SELFMADE' ORDER BY place, seq, id;

PRINT '== translation 数量 ==';
SELECT scope, ref_key, locale, text, source FROM yj_translation
WHERE ref_key IN (N'数量', N'总数量', N'子批次') ORDER BY ref_key, locale;

PRINT '== row counts ==';
SELECT (SELECT COUNT(*) FROM rd_selfmade_head) AS heads,
       (SELECT COUNT(*) FROM rd_selfmade_detail WHERE ISNULL(asp_cancel,'N') <> 'Y') AS liveDetails;

PRINT '== column MS_Description ==';
SELECT c.name, CAST(ep.value AS nvarchar(400)) AS descr
FROM sys.columns c
LEFT JOIN sys.extended_properties ep ON ep.major_id = c.object_id AND ep.minor_id = c.column_id
     AND ep.name = N'MS_Description' AND ep.class = 1
WHERE c.object_id = OBJECT_ID(N'dbo.rd_selfmade_detail') ORDER BY c.column_id;
