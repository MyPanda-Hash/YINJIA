SET NOCOUNT ON;
PRINT '--- yj_panel cols ---';
SELECT c.name FROM sys.columns c WHERE c.object_id=OBJECT_ID('dbo.yj_panel') ORDER BY c.column_id;
PRINT '--- yj_field cols ---';
SELECT c.name FROM sys.columns c WHERE c.object_id=OBJECT_ID('dbo.yj_field') ORDER BY c.column_id;
PRINT '--- head cols ---';
SELECT c.name, t.name AS type, c.max_length, c.is_nullable
FROM sys.columns c JOIN sys.types t ON t.user_type_id=c.user_type_id
WHERE c.object_id=OBJECT_ID('dbo.rd_equip_use_head') ORDER BY c.column_id;
PRINT '--- detail cols ---';
SELECT c.name, t.name AS type, c.max_length, c.is_nullable
FROM sys.columns c JOIN sys.types t ON t.user_type_id=c.user_type_id
WHERE c.object_id=OBJECT_ID('dbo.rd_equip_use_detail') ORDER BY c.column_id;
PRINT '--- yj_panel RD_EQUIP_USE ---';
SELECT * FROM yj_panel WHERE panel_code='RD_EQUIP_USE';
PRINT '--- yj_field RD_EQUIP_USE ---';
SELECT * FROM yj_field WHERE panel_code='RD_EQUIP_USE' ORDER BY place,seq,id;
PRINT '--- counts ---';
SELECT COUNT(*) AS heads FROM dbo.rd_equip_use_head;
SELECT COUNT(*) AS details FROM dbo.rd_equip_use_detail;
PRINT '--- sample heads ---';
SELECT TOP 5 * FROM dbo.rd_equip_use_head ORDER BY id DESC;
PRINT '--- sample details ---';
SELECT TOP 8 * FROM dbo.rd_equip_use_detail ORDER BY id DESC;
