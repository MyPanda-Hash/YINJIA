SET NOCOUNT ON;
PRINT '--- 1. panels ---';
SELECT panel_code, panel_name, head_table FROM dbo.yj_panel WHERE panel_code IN ('QC_BHC','QC_BHCP','QC_PROC_INSP','QC_ASM_INSP');

PRINT '--- 2. yj_field 客户 in PROC/ASM insp ---';
SELECT panel_code, label, col_name, seq, place, visible, hidden, editable, data_type
FROM dbo.yj_field WHERE panel_code IN ('QC_PROC_INSP','QC_ASM_INSP') AND (label LIKE N'%客户%' OR col_name LIKE N'%客户%')
ORDER BY panel_code, seq;

PRINT '--- 3. physical cols 客户 in insp heads ---';
SELECT t.name AS tbl, c.name AS col
FROM sys.columns c JOIN sys.tables t ON t.object_id=c.object_id
WHERE t.name IN ('qc_proc_insp_head','qc_asm_insp_head') AND c.name LIKE N'%客户%';

PRINT '--- 4. QC_BHC / QC_BHCP fields ---';
SELECT panel_code, label, col_name, seq, place, visible, hidden, editable, data_type
FROM dbo.yj_field WHERE panel_code IN ('QC_BHC','QC_BHCP') ORDER BY panel_code, seq, id;

PRINT '--- 5. physical cols QC_BHC/QC_BHCP tables ---';
SELECT t.name AS tbl, c.name AS col, ty.name AS typ, c.max_length
FROM sys.columns c
JOIN sys.tables t ON t.object_id=c.object_id
JOIN sys.types ty ON ty.user_type_id=c.user_type_id
WHERE t.name IN ('qc_bhc','qc_bhc_cp') ORDER BY t.name, c.column_id;

PRINT '--- 6. translations ---';
SELECT scope, ref_key, locale, text FROM dbo.yj_translation
WHERE ref_key IN (N'责任人', N'落款责任人', N'处理意见', N'处理意见说明') ORDER BY scope, ref_key, locale;

