# 服务器补迁移取证(2026-12-07)

服务器 `yj_schema_log` 上次停在 `migrate-wh-role-align-20261202.sql`(2026-12-02 14:06)。
本次把「迁移链 − 服务器账本」的差值补掉,两账套都执行。jar 未换(WinRM 认证被拒,见 `deploy/部署台账.md` #92)。

## 文件

| 文件 | 用途 |
|---|---|
| `DbSyncRemote.java` | `tools/DbSync.java` 的服务器副本:只把 JDBC 主机改成 `36.140.66.163`,其余(清单顺序 / 内容哈希 / `yj_schema_log` 补登 / 目标库守卫)完全一致 |
| `_Pending.java` | **只读**探针:算「本地 `tools/db-migrations.txt` − 服务器 `yj_schema_log`」的待执行清单 |
| `_LogCount.java` | 只读:数 `yj_schema_log` 行数 + 最近 6 条 |
| `_SchemaCheck.java` | 只读:核对 `wo_mixing_list` 六个新列、`bs_mix_bom.版本号` |
| `pending-prod.txt` / `pending-test.txt` | 补迁移前 |
| `pending-prod2.txt` / `pending-test2.txt` | 补迁移后(只剩被剔除的那条) |
| `run-prod.log` / `run-test.log` | 8 条脚本逐条退出码 + 批次输出 |

## 复跑

```powershell
cd D:\YINJIA-main\tools
$env:JAVA_TOOL_OPTIONS='-Dstdout.encoding=UTF-8'
java -cp lib\mssql-jdbc.jar archive/_deploy-20261207/_Pending.java HSDZ_MES
java -cp lib\mssql-jdbc.jar archive/_deploy-20261207/DbSyncRemote.java run migrate-mix-record-params-20261206.sql
$env:YINJIA_SQL_DB='HSDZ_MES_TEST'
java -cp lib\mssql-jdbc.jar archive/_deploy-20261207/DbSyncRemote.java run migrate-mix-record-params-20261206.sql
```

## 结论

- 两账套各 +8 条:`yj_schema_log` 915 → **923**。
- 剔除 `migrate-org-from-server-20261111.sql`(开发机专用:按服务器 2026-11-11 备份配置**本机**组织结构)。
- ⚠ 本次**未做库备份**(直连通道不走 `deploy_src.py` 的备份步骤);8 条均幂等加列/加字段/加译名/条件回填。
