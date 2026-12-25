-- 手机扫码独立授权。只在首次执行时复制当时的可见角色，日后重跑不能恢复已撤销的授权。
SET XACT_ABORT ON;
IF EXISTS (SELECT 1 FROM dbo.yj_schema_log WHERE script_name=N'migrate-mobile-pages-20261222.sql')
    RETURN;

BEGIN TRANSACTION;
DECLARE @map TABLE (src varchar(60), dest varchar(60) PRIMARY KEY, kind varchar(16));
INSERT INTO @map VALUES
    ('OTHER_OUT','MOBILE_OTHER_PICK','entry'),
    ('MATERIAL_RET','MOBILE_OTHER_RET','entry'),
    ('MIX_SCAN','MOBILE_MIX_CONFIRM','confirm'),
    ('MIX_SCAN','MOBILE_MIX_QUERY','query'),
    ('SEMI_PRINT','MOBILE_FRAME_LABEL','print'),
    ('WO_BOM_SHEET','MOBILE_WO_BOM_SHEET','print'),
    ('RD_SPIKE_WATER','MOBILE_LAB_SPIKE_WATER','entry'),
    ('RD_EQUIP_USE','MOBILE_LAB_EQUIP_USE','entry'),
    ('RD_INSTR_USE','MOBILE_LAB_INSTR_USE','entry'),
    ('QC_FIRST_INSP','MOBILE_FIRST_INSP','quality'),
    ('QC_LINE_PATROL','MOBILE_LINE_PATROL','quality');

DECLARE @expected TABLE (role_id int, panel_code varchar(60), perms varchar(100), PRIMARY KEY(role_id,panel_code));
INSERT INTO @expected
SELECT r.role_id, m.dest, 'view,query'
    + CASE WHEN m.kind='print' AND p.csv LIKE '%,print,%' THEN ',print'
           WHEN m.kind='confirm' AND p.csv LIKE '%,save,%' THEN ',save'
           WHEN m.kind='entry' AND (p.csv LIKE '%,add,%' OR p.csv LIKE '%,modify,%') THEN ',add'
           WHEN m.kind='quality' THEN
               CASE WHEN p.csv LIKE '%,add,%' THEN ',add' ELSE '' END
             + CASE WHEN p.csv LIKE '%,modify,%' THEN ',modify' ELSE '' END
           ELSE '' END
FROM dbo.yj_role_panel r JOIN @map m ON m.src=r.panel_code
CROSS APPLY (SELECT ','+REPLACE(r.perms,' ','')+',' AS csv) p
WHERE p.csv LIKE '%,view,%';

INSERT INTO dbo.yj_role_panel(role_id,panel_code,perms,can_approve)
SELECT e.role_id,e.panel_code,e.perms,'N' FROM @expected e
WHERE NOT EXISTS (SELECT 1 FROM dbo.yj_role_panel t WITH (UPDLOCK,HOLDLOCK)
                  WHERE t.role_id=e.role_id AND t.panel_code=e.panel_code);
PRINT CONCAT(N'新增手机授权数 ',@@ROWCOUNT);
IF EXISTS (SELECT role_id,panel_code FROM @expected
           EXCEPT SELECT role_id,panel_code FROM dbo.yj_role_panel)
    THROW 51000,N'手机扫码授权缺失',1;
COMMIT TRANSACTION;
