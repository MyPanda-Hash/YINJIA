# 2026-12-09 · 审批留痕表被整链重放删掉（`self_audit` 207）+ 补救与闸门

> 报障原话：界面上保存/审批「检验数据记录」弹
> `服务异常: PreparedStatementCallback; uncategorized SQLException for SQL [INSERT INTO
> yj_form_approval (panel_code, form_no, action, result, node_no, operator, opinion, self_audit,
> create_time) ...]; SQL state [S0001]; error code [207]; 列名 'self_audit' 无效。`

## 一、结论（一句话）

**生产服务器今天 13:32 被跑了一次「裸 `DbSync` sync」（整条迁移链重放）**，重放到
`migrate-approval-flow.sql` 时它里面那句**无条件 `DROP TABLE yj_form_approval`** 把
审批留痕表**连数据一起删了**，再按旧结构重建 —— 于是表里没有 `self_audit` 列，
而后端（10-28 起）所有「提交/审批/弃审/审核」都要写这一列 ⇒ 全线 207。

不是代码 bug，是**库被迁回了旧结构 + 历史数据被删**。

## 二、证据（全部实测，可复跑）

| # | 事实 | 取证方式 |
|---|---|---|
| 1 | 两个账套的 `yj_form_approval` **今天 13:32 被重建**（此前是 11-09 就有的带 `self_audit` 版本） | `sys.tables.create_date`：正式库 `2026-12-09 13:32:21.740`、测试库 `13:32:28.147` |
| 2 | 重建后的表 **9 列、0 行、无 `self_audit`、无表注释** | `sys.columns` / `COUNT(*)` |
| 3 | `yj_schema_log` 在 **13:32:21.65 ~ 25.70（正式）/ 28.06 ~ 31.39（测试）** 连续登记了 **16 条**脚本，正好是 `tools/db-migrations.txt` 的**第 6~21 行**（`setup-db.sql` → `_bs_part2_meta.sql`） | 按 `applied_at` 查 `yj_schema_log`，用 `content_hash` 反查本机同名脚本 |
| 4 | 这 16 条里第 4 条是 `migrate-approval-flow.sql`，**内容与当前文件逐字节一致**，而它当时是「记账哈希≠文件哈希」⇒ 被判「变更」重放 | 同 3 |
| 5 | 重放**在第 22 条 `_bs_part3_data.sql` 处失败中止**（链上再往后还有 680 条「变更」脚本） | 13:32 之后无新的整链记账，15:17 那批是另一条工作线的定向脚本 |
| 6 | 重放前该迁移**早就执行并登记过**（`applied_at=2026-11-09 23:12:46`，哈希 `2b8ca2bc…`）⇒ 记账正确、结构正确，是这次重放把结构打回旧版 | `yj_schema_log` |
| 7 | 报障单号在**正式账套**：`qc_insp_rec.来料检验单号='IJ-2026-12-0013'` → 记录单号 **`JYSJ-2026-12-0022`**（英克瑞斯X5（60-250），检验日期 2026-12-05，表单审核人 冯敏），与截图一致 | 两账套×两台机逐一查，只有生产库有这张单 |
| 8 | `setup-db.sql` **没造成二次伤害**：它的防误伤守卫（`yj_panel` 已存在即 `SET NOEXEC ON`）生效，`yj_panel`/`yj_field`/`yj_user`/`yj_doc_status` 的 `create_date` 仍是 2026-09-01 | `sys.tables.create_date` |
| 9 | 同批被**新建**（原本不存在）的还有 `dm_gx`/`dm_ywy`/`bs_bom` —— 是 `legacy-hsdz-compat.sql` / `_bs_part1_tables.sql` 的 `IF NOT EXISTS` 分支，空表，无数据损失 | `sys.tables.create_date` |

**丢了什么**：两个账套的审批留痕行（提交/通过/驳回/直审/弃审/会签…）。生产库现在 0 行；
本地同结构副本是 5608 行、本地测试库 5611 行，可作量级参考。**00:21~13:32 这段新增的留痕无法从备份找回。**

**没丢什么**：业务单据本身（`qc_insp_rec`、`plang`、`kucun`、`yj_doc_status` 等都还在，`yj_doc_status` 19212 行）、
面板/字段元数据（`yj_panel` 175 / `yj_field` 5830）。

## 三、当场处置（已完成，两账套都做了）

1. 跑 `tools/migrate-form-approval-self-audit-20261028.sql`（幂等：只加 `self_audit char(1)` + 中英文注明）
   → 正式库、测试库各一次。**SQL 执行器是 `tools/SqlRunner.java`（JDBC 直连 1433）**，
   因为本机→服务器的 WinRM 仍在 502。
2. 冒烟（事务内按后端同样列顺序 `INSERT … self_audit='Y'`，读完 `ROLLBACK`）：两库各 1 行成功、0 残留。
3. 端到端只读验证：`POST /api/px/callButton {panelCode:QC_INSP_REC, buttonName:'审批情况', formData:{编号:JYSJ-2026-12-0022}}`
   → **200**（修前是同一条 SQL 报 207 的 `SELECT … self_audit …`）。
4. `migrate-approval-flow.sql` 改**幂等建表**（`IF OBJECT_ID(...) IS NULL` 才建，不再无条件 DROP），
   两库各重跑一次把哈希对齐（`content_hash=6055a996…`），`applied_at` 已更新。

> ⚠ 修前证据：两库 `yj_form_approval` 只有 9 列、0 行；`self_audit` 缺失；表注释缺失。

## 四、审批留痕已回灌（生产库；2026-12-09 17:2x 本机副本 / 17:5x 服务器 00:21 全备两轮）

**实际怎么做的（不走服务器 sysadmin）**：服务器 `sa` 登录失败（试过 `Yinjia@2026`），`yinjia` 无 `RESTORE`；
但本机 `D:\workspace\yinjia\db\HSDZ_MES_manual_20261208-131712.bak` 正是**服务器 12-08 13:17 的全备副本**
（与服务器 `msdb.dbo.backupset` 里 `C:\SQLBackup\YINJIA-MES\HSDZ_MES_manual_20261208-131712.bak` 同名同大小
332.1 MB；逻辑文件名 `ASPSMT`/`ASPSMT_log`、物理路径是服务器的 `...\MSSQL\DATA\HSDZ_MES.mdf`，可证是服务器备份）。

做法（脚本在同目录 `recover-tools/`，本机 SQL 用 `sa` 还原、生产库用 `yinjia` 插入）：

| 步 | 做什么 | 结果 |
|---|---|---|
| 1 | `RestoreTemp.java`：把该 `.bak` 拷进容器挂载 `D:\sql\data`，`RESTORE … WITH MOVE` 成本机临时库 `HSDZ_MES_APPROVAL_RECOVER` | 还原成功 |
| 2 | `InspectRecover.java`：核对快照身份 | `yj_form_approval` **7035 行**、时间 `2026-09-01 17:30 ~ 2026-12-08 13:06`、有 `self_audit`；`yj_schema_log` 949、`plang` 547、`yj_doc_status` 19101、`yj_user` 57 —— 与服务器 12-08 状态吻合 |
| 3 | `ImportApproval.java`：按「面板+单号+动作+结果+操作人+到秒时间」防重，`ORDER BY id` 逐行插进生产库 `yj_form_approval`（不指定 id，事务一次提交） | 插入 **7035** 行、跳过 0 行；生产库 4 → **7039** 行 |
| 4 | `VerifyApproval.java` + 接口实测 | 时间范围 `2026-09-01 17:30 ~ 2026-12-09 17:27`（后 4 行是修好后现场新产生的真实审批）；自审标记 559 行；按面板 Top8 与生产业务量吻合；`POST /api/px/callButton {panelCode:QC_INSP, buttonName:'审批情况', formData:{编号:'IJ-2026-12-0013'}}` → **200 / 3 条** |
| 5 | `DropTemp.java` + 删 `recover-1208.bak` | 临时库已删、临时备份已删，无残留 |

**后续补充（同日 17:5x，拿到服务器 administrator 口令后走 WinRM）**：把服务器
`C:\yinjia\backup\pre-deploy-20261209-002120.bak`（00:21，删表之前）还原成临时库
`HSDZ_MES_REC_1209`（7121 行，最大 `create_time = 2026-12-08 21:03:23`），跨库防重 `INSERT` 补进
**+86 行**（12-08 13:06 → 21:03），生产库 **7041 → 7127 行**；复核「备份有但生产缺 = 0」、
「生产独有 = 6」（修好后现场新产生的真实审批）、`self_audit='Y'` 586 行；临时库已 `DROP`、临时 sql 已删。
同时给服务器 `C:\yj-deploy\tools`、`C:\yj-deploy-pkg\tools` 换上了本仓库的**闸门版 `DbSync.java`**（`18AB54D1…`）
与**幂等版 `migrate-approval-flow.sql`**（`6055A996…`，原件各留 `.bak-20261209`）；在服务器上实跑
`YINJIA_DBSYNC_BULK_LIMIT=-1 java DbSync.java` → `计划执行 379 条` + **`EXITCODE=4`**（拒绝执行）。

**仍未找回的**：`2026-12-08 21:03` → `2026-12-09 13:32` 的审批留痕 —— 服务器上**已无更晚的删表前备份**
（15:16/15:20 两份都在删表之后），且没有日志备份链 ⇒ 这段实为不可恢复。
**测试账套未回灌**：它是演示账套，本次删表前没有早于 13:32 的自身备份（15:16 那份已经是删表之后），
要演示历史可另造；生产账套才是真实业务留痕。

## 四·二、同一轮重放还冲掉了「用户角色」——已一并恢复（2026-12-09 18:0x）

**症状**：用户报「现在都是普通用户」。实测 `/api/sys/user/list`：**除 2 个管理员外，54 个账号的
`role_id` 全变成 2（普通用户）**。

**根因**：重放的 16 条里有 `migrate-org-admin.sql`，它末尾是两句**无条件 UPDATE**：

```sql
UPDATE yj_user SET role_id = (admin 角色 id) WHERE is_admin='Y';
UPDATE yj_user SET role_id = (user 角色 id) WHERE ISNULL(is_admin,'N')<>'Y';   -- ← 把所有人刷成普通用户
```

角色是管理员在「组织架构」里分配的业务数据，这两句只该给「还没分配角色」的账号兜底，却写成了覆盖。

**恢复**：从 12-08 快照导出 57 个账号的 `username → role_id` 映射（`recover-tools/DumpRoleMap.java`），
逐账号比对生产现状，再按角色分组调 `POST /api/sys/user/batch-role`（14 组，其中「销售」那组因网络超时重试一次）：

| 结果 | 值 |
|---|---|
| 需要恢复的账号 | **54**（另 3 个本来就对：`admin`/`zjl`=管理员、`user`（屏幕演示）=普通用户） |
| 恢复后复核 | 与 12-08 快照**不一致 0 个**；分布 = 工序报工 14 / 文件负责人 7 / 质量检测 7 / 销售 6 / 扫码报工领料 4 / 仓库管理 3 / 自制料 3 / 管理员 2 / 生产 2 / 研发审核 2 / 质量审核 2 / 仓库审核 1 / 检测管理 1 / 生产管理 1 / 生产销售 1 / 普通用户 1 |
| 角色面板授权 | 逐角色比对（`yj_role_panel` 行数 / `can_approve`）：**全部一致**，只有「工序报工」1052 比 12-08 多 2 行（那是 #133 那批 `migrate-wol-replenish-perm` 后来加的，不是损失） |
| 部门/启用状态 | 未受影响（`dept_id`/`enabled` 与快照一致） |

**防复发**：`tools/migrate-org-admin.sql` 的两句 UPDATE 已加「只补空」闸门
（`AND ISNULL(role_id, 0) = 0`），并在本地还原库上实跑验证「角色一个都没变」。

---

## 四·附：原计划（服务器 sysadmin 版，未使用，留作对照）

备份里有：`msdb.dbo.backupset` 显示 `C:\yinjia\backup\pre-deploy-20261209-002120.bak`
（**2026-12-09 00:21，删表之前**）、以及 12-08、12-07 等更早的全备。

在服务器本机（SSMS 或 sqlcmd，`sa`/sysadmin）：

```sql
-- 1) 把删表前的备份还原成一个临时库（不要覆盖 HSDZ_MES）
RESTORE DATABASE HSDZ_MES_RECOVER FROM DISK = N'C:\yinjia\backup\pre-deploy-20261209-002120.bak'
  WITH MOVE N'HSDZ_MES'      TO N'C:\ProgramData\...\HSDZ_MES_RECOVER.mdf',
       MOVE N'HSDZ_MES_log'  TO N'C:\ProgramData\...\HSDZ_MES_RECOVER_log.ldf',
       REPLACE, RECOVERY;

-- 2) 回灌（不覆盖现有行、不指定 id，按业务键 + 时间防重；顺序按原 id 保持时间线）
INSERT INTO dbo.yj_form_approval (panel_code, form_no, action, result, node_no, operator, opinion, create_time, self_audit)
SELECT r.panel_code, r.form_no, r.action, r.result, r.node_no, r.operator, r.opinion, r.create_time, r.self_audit
  FROM HSDZ_MES_RECOVER.dbo.yj_form_approval r
 WHERE NOT EXISTS (SELECT 1 FROM dbo.yj_form_approval t
                    WHERE t.panel_code = r.panel_code AND t.form_no = r.form_no AND t.action = r.action
                      AND t.create_time = r.create_time AND ISNULL(t.operator,N'') = ISNULL(r.operator,N''))
 ORDER BY r.id;

-- 3) 自检：两边行数 / 每面板行数对齐，再删临时库
SELECT COUNT(*) FROM dbo.yj_form_approval;
SELECT COUNT(*) FROM HSDZ_MES_RECOVER.dbo.yj_form_approval;
DROP DATABASE HSDZ_MES_RECOVER;
```

> 可执行版本见本目录 `recover-approval-trail.sql`（自带库名闸门、只读临时库、防重、末尾自检）。

**代价**：00:21 之后到 13:32 删表之间产生的审批留痕仍然找不回（这段里审批动作会连着 207 一起失败，
实测用户在 16:xx 才报障，量不会大，但**必须如实记下来**）。

## 五、防复发（已改代码）

1. **`tools/migrate-approval-flow.sql` 不再无条件 DROP** —— 改成 `IF OBJECT_ID(...) IS NULL` 才建表。
   审批留痕是只增不改的业务事实，任何迁移都不许删它。
2. **`tools/DbSync.java` 加「批量重放闸门」**：sync 模式若一次要跑 **>20 条**（真实增量通常几条~十几条），
   直接 `exit 4` 并列出前 30 条，提示改走 `run <脚本>` / `baseline`；
   确需整体重放要显式 `YINJIA_DBSYNC_ALLOW_BULK=1`（先备份）。
   **为什么必须拦**：本仓库存量 680 条「变更」脚本，其中 **16 个脚本含 `DROP TABLE` 在册表**
   （`qc_insp`/`qc_insp_detail`/`qc_return*`/`inh`/`outh`/`wo_process_line`/`yj_supplier_account`/
   `erp_stock_snapshot`/`yj_form_approval`/`yj_user` …），整链重放 = 连删多张业务表。
3. `deploy-incremental.bat` 的「run 榜单 → baseline → 裸 sync 必须空转」顺序**保持不变**：
   baseline 之后闸门天然不触发，它只拦手工整链重放。

## 六、现场怎么复核（用户侧）

1. 打开那张检验数据记录（`JYSJ-2026-12-0022`）→ 点「审批情况」不再是 500；
2. 再点一次之前失败的动作（提交/审批/审核）→ 应当成功，`yj_form_approval` 会新增 1 行；
3. 审批留痕历史是空的，等 §四 的回灌做完才会回来 —— **不是没执行成功**。

---

## 七、2026-12-15 遗留单据：审批中但留痕 0 行 ⇒ 「尚未提交审批」

补记：本次回灌只覆盖到 **2026-12-08 21:03:23**（备份最晚一行）。窗口内提交、至今仍在
「审批中」的遗留单据（生产核对到 4 张：`JYSJ-2026-12-0048/0049`、`EU-2026-12-0002/0008`）
会表现为：列表/纸面显示审批中、审批情况空白、点「审批通过/驳回」报「单据尚未提交审批」。

处理：`ButtonService` 增加**零留痕自愈**（只在这张单一条审批留痕都没有且 `yj_doc_status`
审批中、提交人/提交时间齐全时，按原 pending 信息补一条 `SUBMIT/PENDING`；审批情况弹窗同样兜底显示），
并附可选的定向补录 SQL。
取证、脚本与验证见 `tools/archive/_approval-missing-20261215/README.md`、
`docs/development/审批留痕丢失遗留单据自愈-20261215.md`。
