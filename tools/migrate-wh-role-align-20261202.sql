/* ============================================================
   migrate-wh-role-align-20261202.sql
   「仓库管理(ckgl)」的权限与可见面板对齐「仓库审核(cksh)」——
   两者只差「审批(audit/can_approve)」与「本人自审(selfaudit)」

   用户口径(2026-12-02 原文):
     「仓库管理要求的权限和仓库审核除了审核和自审外都一样,看到的面版也要一样。
      服务器的,我新增加了 3 个账号。手机端也一样。」

   现场(服务器 HSDZ_MES 实测,证据 tools/archive/_wh-role-align-20261202/):
     · 仓库审核 cksh(1043)有 111 张面板,张张带 audit + selfaudit;
     · 仓库管理 ckgl(1031)只有 101 张,其中 **56 张也带 audit + can_approve='Y'**
       —— 等于仓库管理的人现在也能审批(与「审批归仓库审核」的口径冲突);
     · 仓库管理独有 2 张:PROD_PICK(生产领料)/ PROD_REPORT(生产报工)
       —— 都是 2026-10-30 改版后的**旧码别名**(现行码 MOBILE_PICK / MOBILE_REPORT),
       两边都已有现行码授权 ⇒ 删旧码行不影响手机端领料/报工(PagePanelRegistry.ALIASES 双向认);
     · 仓库审核独有 12 张:CGD / KHDD / SO_ORDER / PU_ORDER(_DETAIL/_STATS) /
       SALES_ORDER_DETAIL(_STATS) / QC_INSP / SUPPLIER_ACCOUNT / SUPPLIER_PU_ORDER / PRINT_STATION。

   本条只动 ckgl,不碰 cksh:
     ① 面板集合 := cksh 的面板集合(补 12 张、删 ckgl 独有的 2 张旧码行);
     ② 每张权限词 := cksh 的词去掉 audit / selfaudit,按固定顺序归一
        (specapprove「规格书批准」等非审批动作保留 —— 它不等于审批这张单);
     ③ can_approve := 'N'(仓库管理不再出现审批按钮;审批只归仓库审核 / 管理员);
     ④ 手机端不需要另行改:两个角色的 MOBILE_* / MIX_SCAN 授权本来就一致,
        手机端导航只取「手机扫码」一支(business/mobileNav.js)。

   幂等:每次都按 cksh 的现状现算,重复执行 0 行变动;两账套均执行(先正式、后测试)。
   注意:**一次性对齐**。以后若再手工调整 ckgl 权限,不要再重跑本脚本(会拉回 cksh 口径);
        确需重跑时先确认 cksh 仍是对齐基准。
   ============================================================ */
SET NOCOUNT ON;

DECLARE @dbn sysname = DB_NAME();
DECLARE @ckgl int = (SELECT id FROM dbo.yj_role WHERE role_code = N'ckgl');
DECLARE @cksh int = (SELECT id FROM dbo.yj_role WHERE role_code = N'cksh');
IF @ckgl IS NULL OR @cksh IS NULL
BEGIN
    /* RAISERROR 的替换参数只收变量/常量,不能直接写 ISNULL(...)(会报“ISNULL 附近语法错误”) */
    DECLARE @showCkgl int = ISNULL(@ckgl, -1), @showCksh int = ISNULL(@cksh, -1);
    RAISERROR(N'[FAIL] %s:yj_role 缺少 ckgl 或 cksh(ckgl=%d, cksh=%d),脚本中止', 16, 1,
              @dbn, @showCkgl, @showCksh);
    RETURN;
END

/* ① 按 cksh 现算目标授权:去 audit/selfaudit + 固定词序 */
IF OBJECT_ID('tempdb..#wh_src') IS NOT NULL DROP TABLE #wh_src;
;WITH w AS (
    SELECT DISTINCT
           RTRIM(s.panel_code) AS panel_code,
           LTRIM(RTRIM(n.c.value('.', 'nvarchar(200)'))) AS word
    FROM (SELECT panel_code, perms FROM dbo.yj_role_panel WHERE role_id = @cksh) s
    CROSS APPLY (SELECT CAST('<w>' + REPLACE(ISNULL(s.perms, N''), N',', N'</w><w>') + N'</w>' AS xml) AS x) q
    CROSS APPLY q.x.nodes('/w') n(c)
)
SELECT panel_code,
       ISNULL(STUFF((SELECT N',' + x.word
                       FROM w x
                      WHERE x.panel_code = w0.panel_code
                        AND x.word <> N''
                        AND x.word NOT IN (N'audit', N'selfaudit')
                      ORDER BY CASE x.word
                                 WHEN N'view' THEN 1 WHEN N'query' THEN 2 WHEN N'add' THEN 3
                                 WHEN N'modify' THEN 4 WHEN N'modlog' THEN 5 WHEN N'del' THEN 6
                                 WHEN N'export' THEN 7 WHEN N'print' THEN 8 WHEN N'audit' THEN 9
                                 WHEN N'field' THEN 10 WHEN N'warn' THEN 11 WHEN N'selfaudit' THEN 12
                                 WHEN N'specapprove' THEN 13 WHEN N'save' THEN 14 WHEN N'create' THEN 15
                                 WHEN N'pick' THEN 16 WHEN N'submit' THEN 17 WHEN N'report' THEN 18
                                 WHEN N'entry' THEN 19 WHEN N'confirm' THEN 20 WHEN N'config' THEN 21
                                 WHEN N'supplier' THEN 22 ELSE 99 END
                      FOR XML PATH(''), TYPE).value('.', 'nvarchar(max)'), 1, 1, N''), N'') AS perms,
       CAST('N' AS char(1)) AS can_approve
INTO #wh_src
FROM (SELECT DISTINCT panel_code FROM w) w0;

/* 安全闸:目标行数必须与 cksh 一致且不少于 50(防止 cksh 被清空时把 ckgl 也清空) */
DECLARE @nSrc int = (SELECT COUNT(*) FROM #wh_src);
DECLARE @nCksh int = (SELECT COUNT(*) FROM dbo.yj_role_panel WHERE role_id = @cksh);
IF @nSrc < 50 OR @nSrc <> @nCksh
BEGIN
    RAISERROR(N'[FAIL] %s:目标授权算出来 %d 张,与仓库审核 %d 张不一致(或 < 50),脚本中止', 16, 1,
              @dbn, @nSrc, @nCksh);
    RETURN;
END

DECLARE @nBefore int = (SELECT COUNT(*) FROM dbo.yj_role_panel WHERE role_id = @ckgl);
DECLARE @nDel int = (SELECT COUNT(*) FROM dbo.yj_role_panel rp
                      WHERE rp.role_id = @ckgl
                        AND NOT EXISTS (SELECT 1 FROM #wh_src s WHERE s.panel_code = RTRIM(rp.panel_code)));

/* ② 删:ckgl 有、cksh 没有的面板(严格一致) */
DELETE rp FROM dbo.yj_role_panel rp
 WHERE rp.role_id = @ckgl
   AND NOT EXISTS (SELECT 1 FROM #wh_src s WHERE s.panel_code = RTRIM(rp.panel_code));

/* ③ 补:cksh 有、ckgl 没有的面板 */
DECLARE @nIns int = (SELECT COUNT(*) FROM #wh_src s
                      WHERE NOT EXISTS (SELECT 1 FROM dbo.yj_role_panel rp
                                         WHERE rp.role_id = @ckgl AND RTRIM(rp.panel_code) = s.panel_code));
INSERT INTO dbo.yj_role_panel (role_id, panel_code, perms, can_approve)
SELECT @ckgl, s.panel_code, s.perms, s.can_approve
  FROM #wh_src s
 WHERE NOT EXISTS (SELECT 1 FROM dbo.yj_role_panel rp
                    WHERE rp.role_id = @ckgl AND RTRIM(rp.panel_code) = s.panel_code);

/* ④ 改:两边都有的面板 —— 权限词对齐 cksh(去审批/自审)、审批列归 N */
DECLARE @nUpd int = (SELECT COUNT(*) FROM dbo.yj_role_panel rp
                      JOIN #wh_src s ON s.panel_code = RTRIM(rp.panel_code)
                     WHERE rp.role_id = @ckgl
                       AND (ISNULL(rp.perms, N'') <> s.perms OR rp.can_approve <> s.can_approve));
UPDATE rp SET rp.perms = s.perms, rp.can_approve = s.can_approve
  FROM dbo.yj_role_panel rp
  JOIN #wh_src s ON s.panel_code = RTRIM(rp.panel_code)
 WHERE rp.role_id = @ckgl;

/* ⑤ 自检:无审批/自审残留、面板集合与 cksh 完全一致、权限词逐张等于目标值 */
DECLARE @bad int = (SELECT COUNT(*) FROM dbo.yj_role_panel rp
                     WHERE rp.role_id = @ckgl
                       AND (rp.can_approve <> N'N'
                            OR N',' + ISNULL(rp.perms, N'') + N',' LIKE N'%,audit,%'
                            OR N',' + ISNULL(rp.perms, N'') + N',' LIKE N'%,selfaudit,%'));
DECLARE @diffPanel int = (SELECT COUNT(*) FROM (SELECT RTRIM(panel_code) AS p FROM dbo.yj_role_panel WHERE role_id = @ckgl
                                               EXCEPT
                                               SELECT RTRIM(panel_code) FROM dbo.yj_role_panel WHERE role_id = @cksh) a)
                       + (SELECT COUNT(*) FROM (SELECT RTRIM(panel_code) AS p FROM dbo.yj_role_panel WHERE role_id = @cksh
                                               EXCEPT
                                               SELECT RTRIM(panel_code) FROM dbo.yj_role_panel WHERE role_id = @ckgl) b);
DECLARE @mismatch int = (SELECT COUNT(*) FROM dbo.yj_role_panel rp
                          JOIN #wh_src s ON s.panel_code = RTRIM(rp.panel_code)
                         WHERE rp.role_id = @ckgl AND ISNULL(rp.perms, N'') <> s.perms);
DECLARE @nAfter int = (SELECT COUNT(*) FROM dbo.yj_role_panel WHERE role_id = @ckgl);

IF @bad > 0 OR @diffPanel > 0 OR @mismatch > 0
BEGIN
    RAISERROR(N'[FAIL] %s:仍有 审批/自审 %d 行、面板不对齐 %d 张、权限词不符 %d 张', 16, 1,
              @dbn, @bad, @diffPanel, @mismatch);
    RETURN;
END
RAISERROR(N'[OK] %s:仓库管理 = 仓库审核 − 审批/自审;面板 %d → %d 张(补 %d / 改 %d / 删 %d),越界 0',
          10, 1, @dbn, @nBefore, @nAfter, @nIns, @nUpd, @nDel);
GO
