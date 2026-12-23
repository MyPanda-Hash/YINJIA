-- 手机其他领料申请是独立虚拟页面。只在首次执行时复制原申请人范围，重跑不得恢复已撤销的授权。
SET NOCOUNT ON;
SET XACT_ABORT ON;
IF EXISTS (SELECT 1 FROM dbo.yj_schema_log WHERE script_name=N'migrate-other-pick-page-20261223.sql')
    RETURN;

BEGIN TRANSACTION;

-- 只继承申请页可见、查询、请领权限。工单打印、其他领料出库以及审批权限均不转移。
DECLARE @expected TABLE (role_id int PRIMARY KEY, perms varchar(60) NOT NULL);
INSERT INTO @expected(role_id,perms)
SELECT r.role_id, 'view'
    + CASE WHEN p.csv LIKE '%,query,%' THEN ',query' ELSE '' END
    + CASE WHEN p.csv LIKE '%,create,%' THEN ',create' ELSE '' END
FROM dbo.yj_role_panel r
CROSS APPLY (SELECT ','+REPLACE(r.perms,' ','')+',' AS csv) p
WHERE r.panel_code='MOBILE_PICK_CREATE' AND p.csv LIKE '%,view,%';

INSERT INTO dbo.yj_role_panel(role_id,panel_code,perms,can_approve)
SELECT e.role_id,'MOBILE_OTHER_PICK_CREATE',e.perms,'N'
FROM @expected e
WHERE NOT EXISTS (SELECT 1 FROM dbo.yj_role_panel t WITH (UPDLOCK,HOLDLOCK)
                  WHERE t.role_id=e.role_id AND t.panel_code='MOBILE_OTHER_PICK_CREATE');
PRINT CONCAT(N'新增其他领料申请授权数 ',@@ROWCOUNT);
IF EXISTS (SELECT role_id FROM @expected
           EXCEPT SELECT role_id FROM dbo.yj_role_panel WHERE panel_code='MOBILE_OTHER_PICK_CREATE')
    THROW 51000,N'其他领料申请授权缺失',1;

-- 无快照时直接使用 menus.js。旧快照按相同 seq 和基线顺序在其他领料前插入，不改动原覆盖行。
INSERT INTO dbo.yj_menu_node(menu_code,parent_code,title,seq,hidden,is_new,icon,operator,updated_at,asp_user1,asp_time1)
SELECT N'mobileOtherPickCreate',N'prodScanReg',N'其他领料申请',m.seq,0,0,N'EditPen',
       N'migrate-20261223',SYSDATETIME(),N'migrate-20261223',SYSDATETIME()
FROM dbo.yj_menu_node m
WHERE m.menu_code=N'mobileOtherPick' AND m.parent_code=N'prodScanReg'
  AND NOT EXISTS (SELECT 1 FROM dbo.yj_menu_node t WITH (UPDLOCK,HOLDLOCK) WHERE t.menu_code=N'mobileOtherPickCreate');
PRINT CONCAT(N'新增其他领料申请菜单快照行数 ',@@ROWCOUNT);

INSERT INTO dbo.yj_translation(scope,ref_key,locale,text,source)
SELECT 'panel',N'其他领料申请',v.locale,v.txt,'manual'
FROM (VALUES ('en',N'Other material requests'),('ja',N'その他の払出依頼')) v(locale,txt)
WHERE NOT EXISTS (SELECT 1 FROM dbo.yj_translation t WITH (UPDLOCK,HOLDLOCK)
                  WHERE t.scope='panel' AND t.ref_key=N'其他领料申请' AND t.locale=v.locale);
PRINT CONCAT(N'新增其他领料申请译名数 ',@@ROWCOUNT);
COMMIT TRANSACTION;
