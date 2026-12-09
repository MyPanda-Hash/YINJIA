/* ============================================================================
 * restore-user-roles-after-replay.sql —— 恢复被 2026-12-09 13:32「整链重放」刷掉的角色
 * ----------------------------------------------------------------------------
 * 事故：2026-12-09 13:32:21（服务器 yj_schema_log 实测，正式库与测试库同批），
 *   为给两条 12-15 迁移补哈希，在服务器上跑了 `DbSync sync`，它把 16 条基础脚本判为"内容变了"重放
 *   （见 deploy/部署台账.md #129）。其中 tools/migrate-org-admin.sql 第 84-85 行是**无条件 UPDATE**：
 *
 *     UPDATE yj_user SET role_id = (SELECT id FROM yj_role WHERE role_code='admin' AND is_admin='Y') WHERE is_admin='Y';
 *     UPDATE yj_user SET role_id = (SELECT id FROM yj_role WHERE role_code='user'  AND is_admin='N') WHERE ISNULL(is_admin,'N')<>'Y';
 *
 *   ⇒ 服务器上 55 个非管理员账号的角色**全部**被刷成「普通用户」，原有 研发审核 / 文件负责人 / 销售 /
 *     生产 / 质量审核 / 质量检测 / 仓库审核 / 扫码报工领料 全部丢失。
 *
 * 数据来源：2026-11-11 11:01 的服务器备份（HSDZ_MES_manual_20261111-110118.bak）的组织结构快照，
 *   已落成本机两账套 = tools/migrate-org-from-server-20261111.sql 的 32 个账号（本脚本按 username + role_code 映射）。
 *
 * 口径：
 *   · **按 role_code 映射**，不写死 role_id（两账套 role id 可能不同）；
 *   · 幂等：只 UPDATE「当前值与目标不一致」的行，重复执行 0 行；
 *   · 2026-11-11 之后新建的 25 个账号（id 52~76）没有历史角色可考 —— 脚本**不动**，末尾列出来交人工确认；
 *   · **不进 db-migrations.txt**：这是一次性数据修复，进链会在以后每次 sync 时把后来改的角色再改回去
 *     （和本次事故同一类风险）。
 * ========================================================================== */
SET NOCOUNT ON;

IF OBJECT_ID('tempdb..#m') IS NOT NULL DROP TABLE #m;
CREATE TABLE #m (username nvarchar(40) NOT NULL PRIMARY KEY, role_code nvarchar(40) NOT NULL);

INSERT INTO #m (username, role_code) VALUES
  (N'admin',           N'admin'),
  (N'zjl',             N'admin'),
  (N'cp',              N'rd_review'),
  (N'chenxiuli',       N'rd_review'),
  (N'liulei',          N'rd_file_owner'),
  (N'chaishanyin',     N'rd_file_owner'),
  (N'fengmin',         N'rd_file_owner'),
  (N'yangmaolin',      N'rd_file_owner'),
  (N'qinwenjing',      N'rd_file_owner'),
  (N'chenkeyu',        N'rd_file_owner'),
  (N'mengfanjiao',     N'rd_file_owner'),
  (N'Lily',            N'xiaoshou'),
  (N'LIZIWEI',         N'xiaoshou'),
  (N'xieqin',          N'xiaoshou'),
  (N'Facai_Zhen',      N'xiaoshou'),
  (N'WANGGUANGZHEN',   N'sc'),
  (N'TANCHENG',        N'sc'),
  (N'Smm',             N'scxs'),
  (N'cmj',             N'zhiliangshenhe'),
  (N'fm',              N'zhiliangshenhe'),
  (N'zfy',             N'zhiliangjiance'),
  (N'cyx',             N'zhiliangjiance'),
  (N'cxy',             N'zhiliangjiance'),
  (N'hyl',             N'zhiliangjiance'),
  (N'yyt',             N'zhiliangjiance'),
  (N'txj',             N'zhiliangjiance'),
  (N'jxg',             N'cksh'),
  (N'qietan',          N'smbgll'),
  (N'chengxing',       N'smbgll'),
  (N'zuzhuang',        N'smbgll'),
  (N'hunliao',         N'smbgll'),
  (N'user',            N'user');

/* ---- ① 恢复前快照(留证) ---- */
PRINT N'—— 恢复前 ——';
SELECT u.username, ISNULL(u.real_name, N'') AS real_name, ISNULL(r.role_name, N'') AS 当前角色, m.role_code AS 目标角色码
  FROM #m m
  JOIN yj_user u ON u.username = m.username
  LEFT JOIN yj_role r ON r.id = u.role_id
 ORDER BY u.username;

/* ---- ② 恢复 ---- */
DECLARE @n int;
UPDATE u SET u.role_id = r.id
  FROM yj_user u
  JOIN #m m ON m.username = u.username
  JOIN yj_role r ON r.role_code = m.role_code
 WHERE ISNULL(u.role_id, -1) <> r.id;
SET @n = @@ROWCOUNT;
PRINT N'[恢复] 更新角色行数 = ' + CAST(@n AS nvarchar(10));

/* ---- ③ 对不上的清单(账号不存在 / 角色码不存在) ---- */
IF EXISTS (SELECT 1 FROM #m m WHERE NOT EXISTS (SELECT 1 FROM yj_user u WHERE u.username = m.username)
                                    OR NOT EXISTS (SELECT 1 FROM yj_role r WHERE r.role_code = m.role_code))
BEGIN
    PRINT N'[注意] 下列清单项未匹配(账号或角色码不存在):';
    SELECT m.username, m.role_code,
           CASE WHEN NOT EXISTS (SELECT 1 FROM yj_user u WHERE u.username = m.username) THEN N'账号不存在'
                ELSE N'角色码不存在' END AS 原因
      FROM #m m
     WHERE NOT EXISTS (SELECT 1 FROM yj_user u WHERE u.username = m.username)
        OR NOT EXISTS (SELECT 1 FROM yj_role r WHERE r.role_code = m.role_code);
END
ELSE PRINT N'[OK] 清单内账号与角色码全部存在';

/* ---- ④ 2026-11-11 之后新增、没有历史角色可考的账号(需人工指定) ---- */
PRINT N'—— 需人工确认角色的账号(不在恢复清单内) ——';
SELECT u.id, u.username, ISNULL(u.real_name, N'') AS real_name, ISNULL(d.dept_name, N'') AS dept_name,
       ISNULL(r.role_name, N'') AS 当前角色
  FROM yj_user u
  LEFT JOIN yj_dept d ON d.id = u.dept_id
  LEFT JOIN yj_role r ON r.id = u.role_id
 WHERE ISNULL(u.is_admin, 'N') <> 'Y'
   AND NOT EXISTS (SELECT 1 FROM #m m WHERE m.username = u.username)
 ORDER BY u.id;

/* ---- ⑤ 恢复后分布 ---- */
PRINT N'—— 恢复后角色分布 ——';
SELECT r.role_name AS 角色, COUNT(*) AS 人数
  FROM yj_user u JOIN yj_role r ON r.id = u.role_id
 GROUP BY r.role_name
 ORDER BY COUNT(*) DESC;
