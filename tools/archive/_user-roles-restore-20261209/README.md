# 2026-12-09 服务器「所有人角色被刷成普通用户」事故 —— 取证与回退

## 结论（三问三答）

| 问题 | 答案 |
|---|---|
| **为什么** | 今天 13:32 在服务器上跑 `DbSync sync` 补两条 12-15 迁移的哈希，它把 16 条基础脚本判成"内容变了"并**重放**。其中 `tools/migrate-org-admin.sql` 第 84-85 行是**无条件 UPDATE**：`UPDATE yj_user SET role_id = <普通用户> WHERE is_admin<>'Y'` ⇒ 55 个非管理员账号角色**全部**被刷成「普通用户」。脚本头部虽然写着"幂等、不得覆盖用户配置"，但这两行没有守卫（事故同日已加 `role_id IS NULL`）。 |
| **什么时候** | **2026-12-09 13:32:21**（正式库）/ **13:32:28**（测试库）——`yj_schema_log` 实测，与 `deploy/部署台账.md` #129 记的那次「整链重放 16 条历史脚本」同一时刻（该条的回滚点 `app-20261209-133114.jar` = 13:31:14）。台账当时只记了 i18n 词条与面板分组被覆盖，**漏记了角色被刷**。 |
| **能不能回退** | 能，分两批（见下）。32 个老账号可立即恢复（数据在手）；2026-11-11 之后新建的 25 个账号没有历史角色可考，要等 `C:\yinjia\backup\pre-deploy-20261209-002120.bak`（00:21，重放之前）能读到才精确恢复。 |

## 证据

```
-- 现场正式库
SELECT role_id, COUNT(*) FROM yj_user GROUP BY role_id;   -- 2|55, 1|2   ← 只剩「普通用户」和「管理员」
SELECT role_name, perms FROM yj_role WHERE id=2;          -- 普通用户:10 个词,无 audit

-- 本机 HSDZ_MES（= 2026-11-11 服务器备份快照，角色完整）
1025 文件负责人 7 / 1026 研发审核 2 / 1029 销售 4 / 1033 生产 2 / 1036 生产销售 1 /
1039 质量审核 2 / 1040 质量检测 6 / 1043 仓库审核 1 / 1049 扫码报工领料 4 / 2 普通用户 1

-- 罪魁（tools/migrate-org-admin.sql 第 84-85 行，事故前版本）
UPDATE yj_user SET role_id = (SELECT id FROM yj_role WHERE role_code='user' AND is_admin='N') WHERE ISNULL(is_admin,'N')<>'Y';
```

服务器 57 个账号：**32 个老账号**（id 1/6-40/43/45/47-51）在 11-11 快照里都有角色；
**25 个新账号**（id 52-76：程志/曹飞平/张瑾/练庆文/检测管理/邹新龙/黄淇森/李石开/赵建城/祁勒当/黎庆勇/肖日文/资道义/陈友金/谭成/陈宗杰/秦家友/周光扩/刘学仁/廖志标/段顺山/袁玉/装余均亚/周荣香/陈征维）
是 11-11 之后建的，本地没有它们的历史角色。

## 回退

### 第一批（可立即执行）：32 个老账号

[`restore-user-roles-after-replay.sql`](restore-user-roles-after-replay.sql)

- 按 **username + role_code** 映射（不写死 role_id，两账套通用）；只更新与目标不一致的行 ⇒ 幂等。
- **不进 `db-migrations.txt`**：一次性数据修复，进链会在以后每次 sync 时把后来改的角色再改回去。
- 现场正式库**只读预演**（事务内跑完 `ROLLBACK`）结果：`更新角色行数 = 29`（32 个里 3 个本来就是目标角色/管理员），
  未匹配 0 个，25 个新账号原样不动。
- 执行方式（确认后）：
  ```powershell
  sqlcmd -S 36.140.66.163,1433 -U yinjia -P *** -d HSDZ_MES      -C -f 65001 -b -i tools\archive\_user-roles-restore-20261209\restore-user-roles-after-replay.sql
  sqlcmd -S 36.140.66.163,1433 -U yinjia -P *** -d HSDZ_MES_TEST -C -f 65001 -b -i tools\archive\_user-roles-restore-20261209\restore-user-roles-after-replay.sql
  ```

### 第二批（需服务器访问）：25 个新账号

首选精确来源：`C:\yinjia\backup\pre-deploy-20261209-002120.bak`（**00:21 打的，早于 13:32 重放**）。
做法（需要 SQL sysadmin，服务器本机 `sqlcmd -E` 即是）：
```sql
RESTORE DATABASE HSDZ_MES_PRE FROM DISK=N'C:\yinjia\backup\pre-deploy-20261209-002120.bak'
  WITH MOVE 'HSDZ_MES' TO N'C:\yinjia\backup\tmp_pre.mdf', MOVE 'HSDZ_MES_log' TO N'C:\yinjia\backup\tmp_pre.ldf', REPLACE;
-- 读 yj_user 的 role_id → 生成 UPDATE → 用完 DROP DATABASE HSDZ_MES_PRE
```
⚠ 现在 **WinRM 是 502**（`http://36.140.66.163:5985/wsman`，与台账 #128/#132 同症），走不了；
SMB 445 也不通。等 WinRM 恢复，或由现场 RDP 上机执行。
兜底：把这 25 个人按部门人工指定角色（生产部/仓管部/质量管理部/销售中心/材料研发部），
他们的部门是齐的（见脚本 §④ 输出）。

## 防复发

1. `tools/migrate-org-admin.sql` 两行已加守卫 `AND role_id IS NULL`（**本次修复，已提交**）⇒ 以后重放只给"还没配过角色"的账号补默认值。
2. 同批重放里还有两个已知地雷（台账 #129 已记，未修）：`i18n-fix-refkey.sql`（DELETE 重建 `yj_translation`，机翻缓存与人工词条被覆盖）、
   `migrate-panel-modules.sql`（覆盖 `module_group`）。以后**不要再对生产跑 `DbSync sync`**，补哈希用 `baseline`。
3. 事故后建议：给 `yj_user` 加一张变更留痕表（或至少在 `SysAdminService.userBatchRole/saveUser` 写一条日志），
   否则下次"谁把角色改了/什么时候改的"仍然查不到。
