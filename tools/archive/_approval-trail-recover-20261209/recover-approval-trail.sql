/* =============================================================================
   recover-approval-trail.sql
   -----------------------------------------------------------------------------
   用途：把 2026-12-09 13:32 被「整链重放」删掉的审批留痕 yj_form_approval 从备份里回灌回来。
   事故与取证见同目录 README.md。

   🔴 必须在**服务器本机**用 sysadmin（sa 或等价账号）跑 —— 需要 RESTORE + CREATE DATABASE。
      应用账号 yinjia 只有 db_ddladmin，跑不动这段（实测 IS_SRVROLEMEMBER('sysadmin')=0）。
   🔴 这不是迁移链脚本（不进 tools/db-migrations.txt）：一次性数据修复，跑完即弃。

   步骤（逐段执行，别整段丢进去一次跑完 —— 第 1 段要先确认还原成功）：
     1) 还原备份到临时库 HSDZ_MES_RECOVER（**不覆盖** HSDZ_MES）
     2) 预演：只 SELECT 出「备份里有、正式库没有」的行数与几个样本
     3) 回灌（不指定 id，按业务键 + 时间防重；按原 id 顺序插入以保持时间线）
     4) 自检：两边行数、按面板分布、时间范围
     5) 删临时库

   备份选择：`pre-deploy-20261209-002120.bak`（2026-12-09 00:21，删表之前）。
   更早的全备（12-08、12-07…）也可以，但回灌的时间范围会短一截；
   00:21 → 13:32 之间的留痕**任何备份都找不回**，差额要如实记账。

   幂等：第 3 段可以重复跑（NOT EXISTS 防重）；不会删/改任何现存行。
   ============================================================================= */

SET NOCOUNT ON;
GO

/* ═══════════════ 0. 现场自检:确认这就是那张被删的表 ═══════════════ */
IF DB_NAME() NOT IN (N'HSDZ_MES', N'HSDZ_MES_TEST')
BEGIN
    RAISERROR(N'请在目标账套库(HSDZ_MES / HSDZ_MES_TEST)里执行本脚本,当前库=%s', 16, 1, DB_NAME());
    SET NOEXEC ON;
END
GO

PRINT N'当前库: ' + DB_NAME();
PRINT N'yj_form_approval 行数: ' + CAST((SELECT COUNT(*) FROM dbo.yj_form_approval) AS nvarchar(20));
IF COL_LENGTH('dbo.yj_form_approval', 'self_audit') IS NULL
    RAISERROR(N'self_audit 列不存在 —— 先跑 tools/migrate-form-approval-self-audit-20261028.sql', 16, 1);
GO

/* ═══════════════ 1. 还原备份到临时库(改这两处路径为本机实际路径) ═══════════════ */
/*
RESTORE DATABASE HSDZ_MES_RECOVER
  FROM DISK = N'C:\yinjia\backup\pre-deploy-20261209-002120.bak'
  WITH MOVE N'HSDZ_MES'     TO N'C:\yinjia\backup\HSDZ_MES_RECOVER.mdf',
       MOVE N'HSDZ_MES_log' TO N'C:\yinjia\backup\HSDZ_MES_RECOVER_log.ldf',
       REPLACE, RECOVERY;
-- 测试账套的回灌同理,备份换成 pre-deploy-20261209-1520-TEST.bak 之前的那一份(若还留着),
-- 临时库名换成 HSDZ_MES_RECOVER_TEST,其它照抄。
*/

/* ═══════════════ 2. 预演:备份比正式库多多少行(还原成功后再跑) ═══════════════ */
SELECT N'备份(00:21)' AS 口径, COUNT(*) AS 行数 FROM HSDZ_MES_RECOVER.dbo.yj_form_approval
UNION ALL
SELECT N'正式库(现在)', COUNT(*) FROM dbo.yj_form_approval;
GO

/* ═══════════════ 3. 回灌(可重复执行) ═══════════════ */
INSERT INTO dbo.yj_form_approval (panel_code, form_no, action, result, node_no, operator, opinion, create_time, self_audit)
SELECT r.panel_code, r.form_no, r.action, r.result, r.node_no, r.operator, r.opinion, r.create_time, r.self_audit
  FROM HSDZ_MES_RECOVER.dbo.yj_form_approval r
 WHERE NOT EXISTS (
        SELECT 1 FROM dbo.yj_form_approval t
         WHERE t.panel_code  = r.panel_code
           AND t.form_no     = r.form_no
           AND t.action      = r.action
           AND t.create_time = r.create_time
           AND ISNULL(t.operator, N'') = ISNULL(r.operator, N''))
 ORDER BY r.id;
PRINT N'回灌行数: ' + CAST(@@ROWCOUNT AS nvarchar(20));
GO

/* ═══════════════ 4. 自检 ═══════════════ */
SELECT N'备份' AS 口径, COUNT(*) AS 行数 FROM HSDZ_MES_RECOVER.dbo.yj_form_approval
UNION ALL
SELECT N'正式库', COUNT(*) FROM dbo.yj_form_approval;
GO
SELECT TOP 10 panel_code, COUNT(*) AS 行数, MIN(create_time) AS 起, MAX(create_time) AS 止
  FROM dbo.yj_form_approval GROUP BY panel_code ORDER BY COUNT(*) DESC;
GO

/* ═══════════════ 5. 收尾:删临时库 ═══════════════ */
/*
ALTER DATABASE HSDZ_MES_RECOVER SET SINGLE_USER WITH ROLLBACK IMMEDIATE;
DROP DATABASE HSDZ_MES_RECOVER;
*/
GO
