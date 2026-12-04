# 取证 · 仓库管理对齐仓库审核（2026-12-02）

用户口径：「仓库管理要求的权限和仓库审核除了审核和自审外都一样，看到的面版也要一样。
服务器的，我新增加了 3 个账号。手机端也一样。」

迁移脚本：`tools/migrate-wh-role-align-20261202.sql`（已进 `tools/db-migrations.txt`）；
说明文档：`docs/development/仓库管理对齐仓库审核-20261202.md`；台账：`deploy/部署台账.md` §89。

## 目录

| 文件 | 用途 |
|---|---|
| `QWhRoles.java` | 对齐前盘点：两角色的授权行、差异、角色下账号、最近新账号（本地/测试/服务器四库） |
| `_q-36_140_66_163-HSDZ_MES.txt` | **服务器正式库对齐前**全量快照（101 行 ckgl + 111 行 cksh + 差异） |
| `_q-HSDZ_MES.txt` / `_q-HSDZ_MES_TEST.txt` | 开发机两库对齐前快照（本地回滚依据） |
| `QDumpWh.java` / `_srv-ckgl-before.tsv` / `_srv-ckgl-rollback.sql` | 服务器正式库对齐前 `ckgl` 101 行逐行快照 + 可直接执行的整份复原 SQL（测试库为 `_srvtest-*`） |
| `QWhMeta.java` / `_meta-out.txt` | 版本/兼容级别（compat 100 ⇒ 不能用 `STRING_SPLIT`/`STRING_AGG`）与 `yj_role_panel` 结构 |
| `verify-wh-role-align.sql` | 对齐核验（只读）：面板集合、审批/自审残留、逐张词集合差异 |
| `_verify-srv-HSDZ_MES.txt` / `_verify-srv-HSDZ_MES_TEST.txt` | 服务器两库核验输出（越界 0） |
| `_run-srv-*.txt` / `_register.sql` | 服务器执行与 `yj_schema_log` 补登证据（哈希 `cd55feed…`） |
| `_q-log.sql` / `_q-log2.sql` | 台账条数核对（914 → 915） |
| `_login-ckgl.json` / `_login-cksh.json` | 临时账号（测试库，用完即删）登录下发的完整权限载荷 |
| `_try3.sql` | 目标权限算式演练（只读）；`_try-src.sql`/`_try2.sql` 是语法排错中间产物 |
| `ego/round-01..11.mjs` | ego 浏览器走查脚本（登录 / 组织架构矩阵 / 角色切换 / 截图尝试） |
| `ego/_out-round-08-matrix-counts.txt` | **界面证据**：两角色 195 行、可见 110、审批 0 vs 83、自审 0 vs 50 |
| `ego/_out-round-11-screenshot-timeout.txt` | 截图超时的现场记录（本应用 `Page.captureScreenshot` 持续 15s 超时） |

## 复跑

```powershell
# 盘点（只读）
cd tools
java -cp lib/mssql-jdbc.jar archive/_wh-role-align-20261202/QWhRoles.java HSDZ_MES 36.140.66.163

# 核验（只读，两库都跑）
java -cp lib/mssql-jdbc.jar SqlRunner.java "jdbc:sqlserver://36.140.66.163:1433;databaseName=HSDZ_MES;encrypt=false" yinjia env archive/_wh-role-align-20261202/verify-wh-role-align.sql

# 再对齐一次（幂等，0 行变动）
java -cp lib/mssql-jdbc.jar SqlRunner.java "jdbc:sqlserver://36.140.66.163:1433;databaseName=HSDZ_MES;encrypt=false" yinjia env migrate-wh-role-align-20261202.sql
```

## 回滚

```powershell
# 服务器正式库：复原为对齐前的 101 行（只动 ckgl）
java -cp lib/mssql-jdbc.jar SqlRunner.java "jdbc:sqlserver://36.140.66.163:1433;databaseName=HSDZ_MES;encrypt=false" yinjia env archive/_wh-role-align-20261202/_srv-ckgl-rollback.sql
```

> 注意：回滚 SQL 是按**对齐前快照**整份替换 `ckgl`；若之后又手工改过 `ckgl`，先导出当前行再回滚。
