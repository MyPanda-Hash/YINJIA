SET NOCOUNT ON;
PRINT '--- ref source of 出货检验单号 + same-name carry candidates ---';
SELECT f.panel_code, f.label, f.data_type, f.editable, f.ref_panel, f.ref_field, f.display_field
FROM dbo.yj_field f
WHERE (f.panel_code IN (N'QC_BHC', N'QC_BHCP') AND f.label IN (N'出货检验单号', N'客户名称', N'产品编码'))
   OR (f.panel_code IN (N'QC_PROC_INSP', N'QC_ASM_INSP') AND f.label IN (N'客户名称', N'产品编码'))
ORDER BY f.panel_code, f.label;

PRINT '--- 客户名称 data source: plang.khdm -> dm_kh ---';
SELECT TOP 5 p.pl_no, p.pl_xc, ISNULL(p.khdm,N'') AS khdm, ISNULL(dk.mc,N'') AS 客户名称
FROM dbo.plang p LEFT JOIN dbo.dm_kh dk ON dk.dm = p.khdm
WHERE ISNULL(p.asp_cancel,'N')<>'Y' AND ISNULL(p.khdm,N'')<>N''
ORDER BY p.id DESC;

PRINT '--- 1. 落款责任人 / 处理意见说明 columns ---';
SELECT t.name AS tbl, c.name AS col, ty.name AS typ, c.max_length
FROM sys.columns c JOIN sys.tables t ON t.object_id=c.object_id JOIN sys.types ty ON ty.user_type_id=c.user_type_id
WHERE t.name IN ('qc_bhc','qc_bhc_cp') AND c.name IN (N'落款责任人', N'处理意见说明') ORDER BY t.name, c.name;

PRINT '--- 2. yj_field rows ---';
SELECT panel_code, col_name, data_type, place, seq, editable, hidden, visible
FROM dbo.yj_field
WHERE panel_code IN (N'QC_BHC', N'QC_BHCP') AND col_name IN (N'落款责任人', N'处理意见说明', N'责任人')
ORDER BY panel_code, seq;

PRINT '--- 3. translations ---';
SELECT scope, ref_key, locale, text FROM dbo.yj_translation
WHERE scope='field' AND ref_key IN (N'落款责任人', N'处理意见说明') ORDER BY ref_key, locale;

PRINT '--- 4. MS_Description ---';
SELECT t.name AS tbl, c.name AS col, CONVERT(nvarchar(200), p.[value]) AS [desc]
FROM sys.extended_properties p
JOIN sys.tables t ON t.object_id=p.major_id
JOIN sys.columns c ON c.object_id=t.object_id AND c.column_id=p.minor_id
WHERE t.name IN ('qc_bhc','qc_bhc_cp') AND c.name IN (N'落款责任人', N'处理意见说明') AND p.name=N'MS_Description'
ORDER BY t.name, c.name;

PRINT '--- 5. backfill(qc_bhc 落款责任人 ← 责任人) ---';
SELECT COUNT(*) AS 有责任人行, SUM(CASE WHEN ISNULL([落款责任人],N'')<>N'' THEN 1 ELSE 0 END) AS 落款有值行
FROM dbo.qc_bhc WHERE ISNULL(asp_cancel,'N')<>'Y';
