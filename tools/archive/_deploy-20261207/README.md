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
## ⚠ 一个必须知道的差异:服务器 `yj_schema_log` 的历史哈希与本地文件不一致

同一份「清单 − 账本」比对,在两台库上结果差别很大:

| 库 | 已登记 | 待执行 | 内容哈希不一致(「内容变了」) |
|---|---|---|---|
| 本机开发库 `127.0.0.1/HSDZ_MES` | 902 | 9 | **0** |
| 服务器 `36.140.66.163/HSDZ_MES` | 923 | 1(仅被剔除那条) | **681** |

本机哈希与文件字节完全对得上;服务器上有 681 条存的是**旧哈希** —— 这些 `tools/*.sql` 在服务器
执行过之后又被本地改过(补注释、补自检、幂等化)。后果:

- 绝对不要在服务器上跑 `DbSync sync`(或任何「按清单整链补跑」的动作):它会把这 681 条
  历史脚本**全部重放一遍**,正是 AGENTS §2.3 第 3 条与 2026-10-05 四单被盖回上一代登记的同类事故。
- 正确做法:先 `_Pending.java` 算出**真正未执行**的那些,再逐条
  `DbSyncRemote.java run <脚本>`(只跑点名的这一条,跑完只补登它自己的哈希)。