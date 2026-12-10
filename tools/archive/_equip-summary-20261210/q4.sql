SET NOCOUNT ON;
PRINT '--- yj_role cols ---';
SELECT c.name FROM sys.columns c WHERE c.object_id=OBJECT_ID('dbo.yj_role') ORDER BY c.column_id;
PRINT '--- EQUIP_SUMMARY grants ---';
SELECT rp.role_id, rp.panel_code, rp.perms, rp.can_approve FROM yj_role_panel rp WHERE rp.panel_code='EQUIP_SUMMARY' ORDER BY rp.role_id;
PRINT '--- translations ---';
SELECT locale, text, source FROM yj_translation WHERE scope='panel' AND ref_key=N'设备使用汇总表' ORDER BY locale;
PRINT '--- schema log ---';
SELECT script_name, applied_at FROM yj_schema_log WHERE script_name LIKE '%equip-summary%';
