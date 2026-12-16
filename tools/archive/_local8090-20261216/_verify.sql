-- 在本机两个账套分别只读执行。对照部署台账 L-20261216-1403。
SET NOCOUNT ON;
IF DB_NAME() NOT IN (N'HSDZ_MES', N'HSDZ_MES_TEST')
    THROW 51000, N'请选择本机 MES 正式或测试账套', 1;

SELECT DB_NAME() AS db_name, COUNT(*) AS logged,
       (SELECT COUNT(*) FROM dbo.yj_panel) AS panels,
       (SELECT COUNT(*) FROM dbo.yj_field) AS fields
FROM dbo.yj_schema_log;

SELECT script_name, content_hash, applied_at FROM dbo.yj_schema_log
WHERE script_name IN (
    N'migrate-supplier-print-over-ratio-20261215.sql',
    N'migrate-qc-dept-sign-20261215.sql',
    N'migrate-mobile-selfmade-photo-perm-20261217.sql',
    N'migrate-record-group-20261028.sql',
    N'migrate-record-group-relabel-20261028.sql'
);

SELECT TYPE_NAME(system_type_id) AS dtype, precision, scale, is_nullable,
       (SELECT setting_value FROM dbo.yj_app_setting
        WHERE setting_key = N'supplier_portal.print_over_ratio') AS default_ratio
FROM sys.columns
WHERE object_id = OBJECT_ID('dbo.yj_supplier_account') AND name = N'print_over_ratio';

SELECT f.panel_code, COUNT(*) AS fields, COUNT(c.column_id) AS physical_cols,
       COUNT(ep.minor_id) AS comments, COUNT(en.ref_key) AS english, COUNT(tw.ref_key) AS traditional
FROM dbo.yj_field f
JOIN dbo.yj_panel p ON p.panel_code = f.panel_code
LEFT JOIN sys.columns c ON c.object_id = OBJECT_ID(N'dbo.' + p.head_table) AND c.name = f.col_name
LEFT JOIN sys.extended_properties ep ON ep.class = 1 AND ep.name = 'MS_Description'
    AND ep.major_id = c.object_id AND ep.minor_id = c.column_id
LEFT JOIN dbo.yj_translation en ON en.scope = 'field' AND en.locale = 'en' AND en.ref_key = f.label
LEFT JOIN dbo.yj_translation tw ON tw.scope = 'field' AND tw.locale = 'zh-TW' AND tw.ref_key = f.label
WHERE f.panel_code IN ('QC_SCP','QC_BHC','QC_BHCP','QC_BHZ','QC_JJF')
    AND (f.col_name LIKE N'%部%日期' OR f.col_name LIKE N'%部%签名')
    AND f.editable = 1 AND f.hidden = 1 AND f.visible = 1 AND f.place = 'header'
GROUP BY f.panel_code ORDER BY f.panel_code;

SELECT COUNT(*) AS eligible, COUNT(t.role_id) AS matched,
       SUM(CASE WHEN t.perms = 'view,query' AND t.can_approve = 'N' THEN 1 ELSE 0 END) AS valid
FROM dbo.yj_role_panel s
LEFT JOIN dbo.yj_role_panel t ON t.role_id = s.role_id AND t.panel_code = 'MOBILE_SELFMADE_PHOTO'
WHERE s.panel_code = 'RD_SELFMADE'
    AND ',' + REPLACE(ISNULL(s.perms, ''), ' ', '') + ',' LIKE '%,view,%';

-- 历史分组登记，缺失时列尺寸或登记列名为 NULL。
SELECT p.panel_code, p.line_table, x.col_expected,
       COL_LENGTH('dbo.' + p.line_table, x.col_expected) AS detail_bytes,
       x.expected_label, f.col_name AS registered_col_name
FROM dbo.yj_panel p
JOIN (VALUES ('RD_EQUIP_USE', N'设备名称', N'设备归属'),
             ('RD_INSTR_USE', N'仪器名称/型号', N'仪器归属'),
             ('RD_SPIKE_WATER', N'测试项目', N'项目归属'))
    x(code, col_expected, expected_label) ON p.panel_code = x.code
LEFT JOIN dbo.yj_field f ON p.panel_code = f.panel_code
    AND f.label = x.expected_label AND f.place LIKE '%detail%';
