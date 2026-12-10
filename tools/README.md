# tools/ — 数据库迁移链与工具脚本

| 属性 | 内容 |
|---|---|
| 文档类型 | 目录说明 |
| 适用场景 | 数据库同步、部署打包、面板/翻译数据生成、回归验证 |
| 维护状态 | 生效(2026-09-13 目录归类整理) |

## 目录结构

```
tools/
├── (根层·平铺)     迁移链:全部 *.sql + db-migrations.txt(唯一权威顺序)
│                    + DbInit/DbSync/SqlProbe/SqlRunner.java + lib\(JDBC 驱动)
│                    + settings.xml(Maven 镜像) + package.json(cjs 依赖)
│                    + pull-sync.bat(git pull + DbSync 增量同步)
│                    + db-legacy-whitelist.txt(数据库规范:冻结/豁免/棘轮登记)
├── scripts/         正式运维脚本:verify-api.ps1、audit-*.ps1、trigger-mt.ps1、
│                    enable-mixed-auth.ps1、build-hot-update.ps1、apply-frontend-only.ps1、start-backend.bat 等
├── gen/             历史数据生成器 gen-*.{cjs,py} + 数据文件(*.tsv/*.jsonl)
│                    + 数据库表清单生成器(GenDbCatalogDump.java + gen-db-catalog.cjs)
│                    + 冻结登记生成器(gen-legacy-whitelist.sql)
├── verify/          验证/冒烟/审计:*-smoke.cjs、*-test.cjs、i18n-verify-*.cjs、
│                    menu-check*.cjs、analyze-panels.cjs、architecture-audit.mjs、
│                    DbNormAudit.java(数据库规范 12 项体检,见 docs/development/数据库规范.md)、
│                    StockReportFieldAudit.java(库存报表字段重复/幽灵列体检)
├── printing/        打印代理(客户电脑部署)的源版与发布闸门:print-agent.ps1(源版,PS5 开发用)、
│                    check-ps2-compat.ps1(Win7/PS2 兼容闸门)、make-print-agent-zip.ps1(打客户分发包)
└── archive/         一次性探针与任务产物(_ 前缀,入库保档;历史会话的诊断脚本)
```

外加两个**不入库**的本地工具链目录:`apache-maven-3.9.9/`(后端构建用,见根目录
`build-appjar.ps1`)与 `node_modules/`(cjs 脚本依赖 ws/opencc-js)。

## 为什么迁移 SQL 平铺在根层

`DbSync.java` 按**当前工作目录**解析 `db-migrations.txt` 与清单内脚本文件名;
`deploy/make-deploy-package.ps1` 非递归拷贝 `tools\*.sql` 进部署包;服务器侧
`C:\yinjia\tools\` 保持同样平铺布局。三处强耦合,因此迁移链**不进子目录**,
新增迁移照旧:写 `tools/migrate-xxx.sql` → 登记进 `db-migrations.txt`。

## 使用速查

| 场景 | 命令(在 tools/ 目录下) |
|---|---|
| 拉取代码 + 增量同步数据库 | `pull-sync.bat`(内部 `java -cp lib\mssql-jdbc.jar DbSync.java`) |
| 只读体检:哪些脚本新增/变更/一致 | `java -cp lib\mssql-jdbc.jar DbSync.java status` |
| 预演(不动库) | `java -cp lib\mssql-jdbc.jar DbSync.java --dry-run` |
| **重放"内容变了"的历史脚本**(危险,默认关闭) | `java -cp lib\mssql-jdbc.jar DbSync.java --replay-changed`(生产库还要 `--force-prod`) |
| 全量初始化 | `java -cp lib\mssql-jdbc.jar DbInit.java`(按同一清单) |
| 临时查询 | `java -cp lib\mssql-jdbc.jar SqlProbe.java` / `SqlRunner.java` |
| API 全链路回归 | `powershell -File scripts\verify-api.ps1`(需后端已启动) |
| 面板配置/条件冒烟 | `scripts\audit-panels.ps1`、`scripts\audit-conditions.ps1` |
| **数据库规范体检**(13 项:命名/注明/元数据漂移/面板对象必备列/链卫生) | `set YINJIA_SQL_PASS=<库口令> & java -cp lib\mssql-jdbc.jar verify\DbNormAudit.java`(两个账套;判定口径见 `docs\development\数据库规范.md` §6) |
| UI 冒烟(CDP) | `node verify\panels-ui-smoke.cjs`(在 tools/ 下运行,依赖 node_modules) |
| **库存报表字段体检**(同名重复列 / 幽灵列;2026-10-15 用户报「库存状况表字段重复」后的回归闸) | `java -cp lib\mssql-jdbc.jar verify\StockReportFieldAudit.java [HSDZ_MES_TEST] [--all]`(默认卡库存报表组 5 面板;`--all` 扫全部 flat 面板,会报出生产排产/排单计划等历史遗留) |
| **桌面看板 e2e**(概览口径 / 销售取数与界面 / 折线可分辨性 / 顶栏) | `node verify\dashboard-overview-api-e2e.cjs`、`dashboard-overview-ui-e2e.cjs`、`dashboard-sales-api-e2e.cjs`、`dashboard-sales-ui-e2e.cjs`、`dashboard-line-ui-e2e.cjs`、`dashboard-topbar-e2e.cjs`(需 8090 已启动;`*-api-*` 只读,`*-ui-*` 走 CDP 无头浏览器) |
| **组织架构 e2e**(重置密码 / 权限配置态返回 / userSave 自锁守卫) | `node verify\orgadmin-password-reset-e2e.cjs`、`orgadmin-perm-back-e2e.cjs`、`user-save-guard-e2e.cjs` ⚠ 最后一个会**写测试账套**(YJ_TEST)并自带夹具与还原 —— 守住「不能停用自己 / 不能自我降权 / 不能停用降权最后一个可用管理员」三条自锁护栏,别在 HSDZ_MES 上跑 |
| 热更新包(仅后端 class) | `pwsh -File scripts\build-hot-update.ps1`(在仓库根或见 deploy/部署说明.md) |
| **打印代理 Win7/PS2 兼容闸门**(改完打印代理、发客户前必跑;13 条规则 + BOM/编码/compat 加载顺序) | `powershell -NoProfile -ExecutionPolicy Bypass -File printing\check-ps2-compat.ps1`(在仓库根或 tools\ 下跑;判定与踩坑见 `tools\archive\_print-agent-win7-20261110\README.md`) |
| **打打印代理分发包**(先过闸门再打,打完回读 zip 里的 `$AgentVersion` 核对) | `powershell -NoProfile -ExecutionPolicy Bypass -File printing\make-print-agent-zip.ps1` → 覆盖 `deploy\yinjia-print-agent.zip` |
| **只换前端增量发布**(不动数据库、不编译后端 class) | `pwsh -File scripts\apply-frontend-only.ps1`(在仓库根运行;`-DryRun` 只检查前置、`-NoBuild` 复用已有 dist、`-Package` 另存 `deploy\app.jar`;做法与坑见脚本头注释) |
| 生成器重跑 | `node gen\gen-xxx.cjs`(历史迁移数据生成,一般不重跑;重跑前先读脚本内注释) |
| **刷新数据库表清单**(表结构变更后必跑) | `java -cp lib\mssql-jdbc.jar gen\GenDbCatalogDump.java` → `node gen\gen-db-catalog.cjs`(重写 `docs\development\数据库表清单.md`) |
| **表使用面审计**(判定「哪些表项目没用」;导入外部数据库包/定期体检时跑) | ① `java -cp lib\mssql-jdbc.jar archive\_TableAudit.java archive\_table-audit HSDZ_MES`(导实库对象/面板/依赖) ② `node archive\_table-refs.cjs`(扫运行期代码 SQL 引用) ③ `node archive\_table-classify.cjs`(四源分类) ④ `node archive\_table-drop-risk.cjs`(待删风险面);产物落 `archive\_table-audit\`,`在册台账 tools\db-inuse-tables.txt` 由 ⑤ `node archive\_gen-inuse-tables.cjs` 生成 |
| **在册台账刷新**(新表登记/清理后) | `node archive\_gen-inuse-tables.cjs` → `tools\db-inuse-tables.txt`(在册 206 张 + 例外保留 3 张;不在册即脏数据) |
| **清杂项测试数据**(留演示数据,可重复执行) | `java -cp lib\mssql-jdbc.jar SqlRunner.java "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES;encrypt=false;trustServerCertificate=true" yinjia env migrate-testdata-cleanup.sql` |
| **灌产品文件演示数据**(两个演示产品+四文件+责任人+一张草稿态变更单+六个部门账号) | 同上,换成 `seed-demo-prodfile.sql` |
| **上线前清空业务数据**(核弹,部署备份前用) | 同上,换成 `migrate-golive-cleanup.sql`(先做保险备份) |

**三个"数据面"脚本的分工**(别用错):

| 脚本 | 干什么 | 什么时候用 | 对演示数据(DEMO-*) |
|---|---|---|---|
| `migrate-testdata-cleanup.sql` | 按特征清**杂项测试单**(探针/空壳/孤儿痕迹),可重复执行 | 平时整理库、给客户演示前 | **保留** |
| `seed-demo-prodfile.sql` | 灌一套能直接跑通流程的演示数据(幂等) | 部署到服务器后让工作人员试功能 | 自己生成 |
| `migrate-golive-cleanup.sql` | 全表 DELETE 业务数据(基础档案/元数据/ERP 订单/期初库存保留) | 正式上线前打部署备份之前 | 一并不留 |

## archive/ 约定

- 会话/任务产生的一次性探针(CDP 走查、DOM 对齐检查、e2e 一次性脚本)、
  诊断输出,统一以 `_` 前缀写入 `tools/archive/`,随所属任务 commit 入库。
- tools 根层的 `_*` gitignore 规则保留作防线,防止再往根层丢临时文件。
- `archive/_walk/`(源 Excel/Word 提取文本)、`archive/_spec-images/`(截图)、
  `archive/_flow-v12/`(设计底稿资料,正式设计文档已移 docs/design/)为历史任务原始素材。
