-- 独立手机页面。仅为现有仓库岗位补初始授权，保留之后管理员调整的动作。
SET XACT_ABORT ON;
BEGIN TRANSACTION;

INSERT INTO dbo.yj_role_panel(role_id,panel_code,can_approve,perms)
SELECT r.id,'MOBILE_RECEIPT','N','view,query,submit'
FROM dbo.yj_role r
WHERE (r.role_code='ckgl' AND r.role_name=N'仓库管理' OR r.role_code='cksh' AND r.role_name=N'仓库审核')
AND NOT EXISTS (SELECT 1 FROM dbo.yj_role_panel p WITH (UPDLOCK,HOLDLOCK)
                WHERE p.role_id=r.id AND p.panel_code='MOBILE_RECEIPT');

-- 旧版把数字 0 写入字符列。仅规范原先的初始授权，不覆盖之后的权限配置。
UPDATE p SET can_approve='N'
FROM dbo.yj_role_panel p JOIN dbo.yj_role r ON r.id=p.role_id
WHERE p.panel_code='MOBILE_RECEIPT' AND p.can_approve='0' AND p.perms='view,query,submit'
  AND ((r.role_code='ckgl' AND r.role_name=N'仓库管理') OR (r.role_code='cksh' AND r.role_name=N'仓库审核'));

INSERT INTO dbo.yj_translation(scope,ref_key,locale,[text],source)
SELECT 'panel',N'仓库收货确认',t.locale,t.title,'manual'
FROM (VALUES ('en',N'Warehouse receipt confirmation'),('ja',N'倉庫受入確認')) t(locale,title)
WHERE NOT EXISTS (SELECT 1 FROM dbo.yj_translation x WITH (UPDLOCK,HOLDLOCK)
                  WHERE x.scope='panel' AND x.ref_key=N'仓库收货确认' AND x.locale=t.locale);
COMMIT TRANSACTION;
