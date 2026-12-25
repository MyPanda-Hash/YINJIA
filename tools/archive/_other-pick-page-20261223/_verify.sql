SET NOCOUNT ON;
SELECT DB_NAME() as ledger, COUNT(*) AS menu_overrides FROM dbo.yj_menu_node;
SELECT menu_code,parent_code,title,seq,hidden,is_new,icon FROM dbo.yj_menu_node
WHERE parent_code IN ('prodScanReg','mobileScan') OR menu_code IN ('prodScanReg','mobileScan','mobilePickCreate','mobileOtherPickCreate','mobileOtherPick')
ORDER BY seq;
SELECT panel_code,perms,COUNT(*) roles FROM dbo.yj_role_panel
WHERE panel_code IN ('MOBILE_PICK_CREATE','MOBILE_OTHER_PICK_CREATE','MOBILE_OTHER_PICK','MOBILE_PICK')
GROUP BY panel_code,perms ORDER BY panel_code,perms;
SELECT scope,ref_key,locale,text,source FROM dbo.yj_translation WHERE ref_key=N'其他领料申请';
SELECT script_name FROM dbo.yj_schema_log WHERE script_name IN ('migrate-other-pick-20261222.sql','migrate-mobile-pages-20261222.sql','migrate-other-pick-page-20261223.sql');
SELECT COUNT(*) AS expected, SUM(CASE WHEN csv LIKE '%,create,%' THEN 1 ELSE 0 END) AS creators FROM dbo.yj_role_panel r
CROSS APPLY (SELECT ','+REPLACE(r.perms,' ','')+',' AS csv) p
WHERE r.panel_code='MOBILE_PICK_CREATE' AND p.csv LIKE '%,view,%';
SELECT COUNT(*) AS missing FROM dbo.yj_role_panel r LEFT JOIN dbo.yj_role_panel t ON t.role_id=r.role_id AND t.panel_code='MOBILE_OTHER_PICK_CREATE'
WHERE r.panel_code='MOBILE_PICK_CREATE' AND ','+REPLACE(r.perms,' ','')+',' LIKE '%,view,%' AND t.role_id IS NULL;
