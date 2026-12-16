/* ============================================================================
 * migrate-mobile-selfmade-photo-perm-20261217.sql
 * 组织架构「角色与面板权限 → 手机扫码」补「自制料制程拍照」这一项
 * ----------------------------------------------------------------------------
 * 用户报障(2026-12-17):
 *   「服务器上组织权限的手机扫码的面版和我们的功能对不上,没有自制料程拍照这一个」
 *
 * 根因:
 *   手机端「自制料制程拍照」原来复用 RD_SELFMADE 面板码授权(见 2026-12-05 迁移),
 *   但 RD_SELFMADE 是「研发管理」组的电脑端面板 ⇒ 权限矩阵「手机扫码」组里
 *   根本没有这一行,现场无法在手机扫码下单独勾选/取消。
 *
 * 本脚本只做两件事(全部幂等):
 *   ① 给「已有 RD_SELFMADE 查看权」的角色补授页面级虚拟面板码
 *      MOBILE_SELFMADE_PHOTO(定义在 PagePanelRegistry,不占 yj_panel 行)
 *      → 授权行落 yj_role_panel,perms = 'view,query';
 *   ② 补面板名 en 译名(AGENTS §2.1:新增面板/页面码必须带译名)。
 *
 * 不改数据:单据仍是 RD_SELFMADE 的 rd_selfmade_head/detail,照片仍挂原附件锚点。
 * 两账套都要执行:先 HSDZ_MES,后 HSDZ_MES_TEST。
 * ========================================================================== */
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF DB_NAME() NOT IN (N'HSDZ_MES', N'HSDZ_MES_TEST')
    THROW 51000, N'请显式选择 HSDZ_MES 或 HSDZ_MES_TEST,禁止在其他数据库执行。', 1;

BEGIN TRY
    BEGIN TRANSACTION;

    DECLARE @panel sysname = N'MOBILE_SELFMADE_PHOTO';
    DECLARE @src sysname = N'RD_SELFMADE';

    -- ① 角色授权:按「手机端原来的可见口径」—— 有 RD_SELFMADE 查看权的角色一并拿到新页面码
    INSERT INTO dbo.yj_role_panel (role_id, panel_code, perms, can_approve)
    SELECT DISTINCT rp.role_id, @panel, N'view,query', 'N'
      FROM dbo.yj_role_panel rp
     WHERE rp.panel_code = @src
       AND ',' + REPLACE(ISNULL(rp.perms, ''), ' ', '') + ',' LIKE '%,view,%'
       AND NOT EXISTS (SELECT 1
                         FROM dbo.yj_role_panel t
                        WHERE t.role_id = rp.role_id
                          AND t.panel_code = @panel);

    -- ② 面板名译名(前端矩阵按中文名显示,译名走 yj_translation)
    INSERT INTO dbo.yj_translation (scope, ref_key, locale, text, source)
    SELECT 'panel', N'自制料制程拍照', 'en', N'Self-made Material Process Photos', 'manual'
     WHERE NOT EXISTS (SELECT 1 FROM dbo.yj_translation
                        WHERE scope = 'panel'
                          AND ref_key = N'自制料制程拍照'
                          AND locale = 'en');

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
GO

/* ══════════════ 三态自检(缺/不对/通过) ══════════════ */
DECLARE @need int = (
    SELECT COUNT(DISTINCT rp.role_id)
      FROM dbo.yj_role_panel rp
     WHERE rp.panel_code = N'RD_SELFMADE'
       AND ',' + REPLACE(ISNULL(rp.perms, ''), ' ', '') + ',' LIKE '%,view,%');
DECLARE @got int = (
    SELECT COUNT(DISTINCT rp.role_id)
      FROM dbo.yj_role_panel rp
     WHERE rp.panel_code = N'MOBILE_SELFMADE_PHOTO'
       AND ',' + REPLACE(ISNULL(rp.perms, ''), ' ', '') + ',' LIKE '%,view,%');
DECLARE @bad nvarchar(400) = N'';
IF @got < @need
    SET @bad += N'MOBILE_SELFMADE_PHOTO 授权数少于 RD_SELFMADE 可见角色数('
              + CAST(@got AS nvarchar(10)) + N'/' + CAST(@need AS nvarchar(10)) + N');';
IF NOT EXISTS (SELECT 1 FROM dbo.yj_translation
                WHERE scope = 'panel' AND ref_key = N'自制料制程拍照' AND locale = 'en')
    SET @bad += N'面板名 en 译名缺失;';
IF @bad <> N'' RAISERROR(@bad, 16, 1);
ELSE PRINT N'mobile selfmade photo permission 自检通过';
GO

/* ══════════════ 结果自述 ══════════════ */
SELECT N'MOBILE_SELFMADE_PHOTO 授权行' AS 项,
       COUNT(*) AS 数量
  FROM dbo.yj_role_panel
 WHERE panel_code = N'MOBILE_SELFMADE_PHOTO'
UNION ALL
SELECT N'RD_SELFMADE 可见角色',
       COUNT(DISTINCT role_id)
  FROM dbo.yj_role_panel
 WHERE panel_code = N'RD_SELFMADE'
   AND ',' + REPLACE(ISNULL(perms, ''), ' ', '') + ',' LIKE '%,view,%';
SELECT N'RESULT: MOBILE-SELFMADE-PHOTO-PERM-READY' AS 结果;
GO
