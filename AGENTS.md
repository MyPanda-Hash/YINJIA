# AGENTS.md — YINJIA-MES 开发规范(AI Agent 必读)

> **本文件只写三样东西**:必须遵守的硬规矩、踩过的坑、文档指针。实现细节一律放进指针文档。
> **读法**:开工先扫 §1 清单 → 命中哪个主题就去查对应小节 → 报错先查 §5。

## 0. 项目一句话

YINJIA-MES = light-mes 面板引擎(Vue3) + Spring Boot + SQL Server `HSDZ_MES`,
面板/字段全部由数据库元数据(`yj_panel` / `yj_field`)驱动,前后端数据键为中文。

---

## 1. 开工前 30 秒清单

| 本次要动什么 | 必读 |
|---|---|
| 新增面板 / 字段 / UI 文案 | §2.1 多语言 |
| 建表、改列、写迁移脚本 | §2.2 数据库基线 + §2.3 迁移纪律 |
| 动正式账套 / 测试账套 | §2.3 两账套 |
| 动库存、批次、出入库 | §2.4 库存批次追溯 |
| 动采购链四单字段 | §2.5 采购链四单 |
| 部署、换 jar、跑迁移 | §2.6 部署与台账 |
| 提交代码 | §2.7 Git |
| 改界面、看效果 | §3 环境与服务 + §4 界面验证 |
| 报错、行为诡异、"上次好好的" | §5 高频错误铁律(13 条;库被"迁回旧版"看 ⑫;手编 class 补丁看 ⑬) |

---

## 2. 不可豁免的硬约束

### 2.1 多语言(2026-08-30 起)

任何**新增面板、字段、UI 功能**,必须同时交付多语言数据,否则视为功能未完成。
**判定标准**:切换英语/日语后,新功能显示目标语言而非中文(原「提交前自检:切换 en 走查新增页面」即此条)。

1. **新增面板**(往 `yj_panel` 插行)同批插入面板名译名(`scope='panel'`,至少 `en`):
   ```sql
   INSERT INTO yj_translation (scope, ref_key, locale, text, source) VALUES
   ('panel', N'<面板中文名>', 'en', N'<英文名>', 'manual');
   ```
2. **新增字段**(往 `yj_field` 插行)同批插入字段译名(`scope='field'`,至少 `en`):
   ```sql
   INSERT INTO yj_translation (scope, ref_key, locale, text, source) VALUES
   ('field', N'<字段中文标签>', 'en', N'<英文标签>', 'manual');
   ```
   同一中文标签全局共享译名;已有译名的标签(`数量`/`备注` 等)无需重复插入。
3. **前端新增 UI 文案**:显示层一律 `{{ tt('中文原文') }}`(`import { tt } from '@/i18n'`),并把译名加进
   `src/i18n/locales/*.js` 的 biz(至少 `en.js`);**禁止**模板里裸写无翻译路径的中文显示(注释除外);
   占位符 / tooltip / 标题同样走 `tt()`。
4. **永不触碰的红线(ADR-0001)**:`dataName` / `buttonName` / 单据状态存储值等**数据键永远中文**,
   不随语言变化;业务事实数据(客户名 / 单据号 / 用户输入)**不翻译**;机翻只兜底显示层零星词条,
   结果缓存进 `yj_translation`(`source='mt'`)。
5. **新增语言**:`INSERT INTO yj_locale VALUES ('ar', N'阿拉伯语', N'العربية', 1, 100);` 插行即可,
   切换器自动出现,词条由机翻初始化、可人工校对升级。

> 实现:`TranslationService`(后端缓存+机翻)、`stores/locale.js`(前端真源)、`tools/i18n-*.sql`。
> 术语与翻译分层见 `GLOSSARY.md`;决策见 `docs/adr/0001-dictionary-only-translation.md`。

### 2.2 数据库基线

1. **新增表必须带中文注明**:`CREATE TABLE` 的迁移脚本必须在**同脚本内**为新表及关键列写
   `MS_Description` 中文扩展属性(幂等写法参照 `tools/migrate-table-comments.sql`、
   `tools/migrate-report-template-comments.sql`)。只建表不注明 = 任务未完成;改动已有表结构时鼓励补注。
2. **建表/改表前先查两份台账**(这是"这张表能不能动"的唯一答案):
   - **全库表清单** `docs/development/数据库表清单.md` —— 全库表与视图逐张登记
     (表名/中文名/列数/关联面板,按 `yj_`/`bs_`/`bd_bl_`/`rd_`/`qc_`/`wo_`/已下架/ERP/遗留/备份 十组);
   - **在册台账** `tools/db-inuse-tables.txt` —— 「确定下来的后台表」(206 张在册 + 3 张例外保留);
     **不在册即脏数据**(未用表已清 244 张,逐表证据 `tools/archive/_table-audit/`)。
   - 第 9 组 `legacy`(`dm_`/`s_`/拼音缩写)仍被面板引用的(`dm_ck`/`kucun`/`mate`/`inh`/`outh`/
     `Porder`/`order_bs`)—— 改动前须评估面板影响;
   - 第 7 组(已下架 `pr_*`/部分 `wo_*`)与第 10 组(`RENAME_*`/`*_bak_*`/`tmp_*`/`t1`/`t2`,
     已清零,体检 10 项棘轮基线 0)—— **禁止新代码引用**;
   - 新增表前缀按清单 §0 选;单据必须 `bd_` 头 + `bl_` 行(或 `*_head` / `*_detail`)成对且带
     `asp_user1/2` + `asp_time1/2`,并在上表登记。
3. 表结构变更后重跑清单末尾两条刷新命令,并随任务提交。
4. **数据库规范**:`docs/development/数据库规范.md` —— 建表/改列/加面板字段的硬规矩 +
   `tools/verify/DbNormAudit.java` 13 项体检 + `tools/db-legacy-whitelist.txt` 冻结与棘轮登记。
   **新增表/列/字段必须满足该规范;体检 FAIL 视为任务未完成**。移交前在 `tools/` 下跑
   `java -cp lib/mssql-jdbc.jar verify/DbNormAudit.java`(需 `YINJIA_SQL_PASS`,两个账套都跑)。

### 2.3 迁移纪律与两账套

系统有**两个账套**,登录页「登录工厂」选择即切换(ADR-0003):

| 登录工厂 | 库 | 用途 |
|---|---|---|
| YINJIA-MES | `HSDZ_MES`(正式) | **只录真实业务** |
| YINJIA-MES·测试库 | `HSDZ_MES_TEST`(测试) | 演示 / 试用 / 批量造数 |

1. **一切库变更必须两个账套都执行**(先正式、后测试;脚本必须幂等)。**只跑一个 = 任务未完成**。
2. **迁移链唯一权威 = `tools/db-migrations.txt`**;执行用 `tools/` 下
   `YINJIA_SQL_DB=HSDZ_MES_TEST java -cp lib/mssql-jdbc.jar DbSync.java`
   (`lib\mssql-jdbc.jar` 为 Windows 开发机写法,macOS 用 `lib/mssql-jdbc.jar` 相对路径即可)。
   `DbSync` 四模式:`sync`(默认增量,**只跑新增;内容变了的默认跳过、不重跑**) / `status`(只读体检:新增/变更/一致) /
   `baseline`(只登记不执行) / `run <脚本>`(强制跑一条)。另有 `--dry-run`(只报告不动库)。
   **部署限制(2026-12-09 事故后加,见 `deploy/部署台账.md` #129/#135)**:要重放"内容变了"的历史脚本必须显式
   `--replay-changed`,**生产库还要再加 `--force-prod`**,否则 `DbSync` 直接 `exit 4` 拒绝。
   因为 2026-12-09 13:32 裸跑 `sync` 把 16 条基础脚本重放:`migrate-org-admin.sql` 两行无条件 UPDATE 把 55 个
   账号角色刷成「普通用户」、`_bs_part3_data.sql` 灌了 208 行演示数据、`i18n-fix-refkey.sql` 清空翻译表。
   **铁律:`sync` 不要在生产上用来"补哈希"** —— 补哈希用 `baseline`,或单条 `run <脚本>`。
   **判断能不能 baseline 要先有证据**:用 `tools/archive/_verify-migration-claims.mjs` 逐条核对脚本
   声明的对象(表/列/视图/面板/字段)是否已存在。
3. **`yj_schema_log` 按内容哈希记账** ⇒ 改动任何 `tools/*.sql` 的字节,下次就会被判"未执行"而重跑
   (历史脚本重跑会撞 schema 演进、甚至重复灌演示数据)。**改了脚本就主动重跑一次**(幂等)把哈希对齐,
   生产 + 测试库各一次。
4. **测试库会陈旧,"补迁移"修不好它**:它是某个时间点的正式库快照,同名对象可能与正式库**结构不同源**
   (实测 `bl_dispatch` 在测试库是英文列、正式库是中文列 ⇒ `IF OBJECT_ID(...) IS NULL CREATE TABLE`
   永远 no-op,补迁移只会一路报「列名无效」)。
   **判定**:同一面板查询,正式库 200 而测试库报「列名 'x' 无效」⇒ 结构陈旧,**不要逐表补,直接重建**:
   ```powershell
   powershell -ExecutionPolicy Bypass -File tools\scripts\make-test-db.ps1   # 需 SQL sysadmin,会覆盖测试库数据
   ```
   ⚠ 重建会 `ALTER DATABASE … SINGLE_USER WITH ROLLBACK IMMEDIATE`,踢掉 8090 连测试库的连接池
   (正式库池不受影响、应用不停,Hikari 自愈)。详见 `docs/development/环境与数据库.md`「测试库」节。

### 2.4 库存批次追溯(正式上线前必须验证,2026-10-19 起)

**唯一基线 = `docs/development/上线前必验-库存批次追溯.md`。**
背景:当前库存**不按批次号追溯**(金蝶无批次商品统一填默认批号 `PC0000`,MES 按 `(物料,仓库,批号)`
分账 ⇒ 470 行负结存里**只有 2 个组合是真缺货**,其余是批次错配的假象)。用户口径:验收期**先不按批次**、
保证无批次也能正常出库、先过验收;但**正式上线当天必须**:① 按上线日重新导入金蝶期初;
② 所有出库**必填批次号**;③ 日期在前的**先出库**、**可按批次多批出库**、出库**按批次号核销**。

1. **动库存明细前先自问**:本次改动是否涉及正式上线?涉及则先跑通该文档 §五 的 5.1~5.4 四条验收标准,
   并在汇报里写明结论。
2. **触发范围**(命中即必须重读该文档):`StockLedgerService` / `StockFlowService` / `kucun` / `inh` /
   `outh` / `v_stock_*` 视图 / `InvCostService` / `StockMonthCloseService` / `StockWarnService` /
   六张出入库单据面板的批号字段与必填性 / 期初导入 / 金蝶库存同步。
3. **验收期的权宜之计要留痕**:为"先过验收"而忽略批次的写法(如出库校验改按 `(物料,仓库)` 合计),
   必须在代码注释里标 `// 【上线前改写】` 并指向该文档,否则上线切换时会被当成"正确实现"保留。
4. **库存数量真源 = 金蝶真实账套(2026-11-10 起)**:每 5 分钟一轮,**先跑库存、再跑档案/订单**,
   同入口 `deploy/sync.mjs`(库存实现 `deploy/sync-stock.mjs` 的 `runStockSync`,也可单独
   `node sync-stock.mjs`;计划任务只有一个 `JdySalOrderSync`)。库存那步把金蝶 `inv_inventory_ims`
   现存量**覆盖进 `kucun.yl`**,逐键差异落 `erp_stock_snapshot`、每轮日志落 `erp_stock_sync_log`。
   口径/闸门/回滚见 `docs/development/金蝶库存同步-以金蝶为准.md`。动库存代码前必须知道两条:
   ① **只认"已转ERP + 金蝶人工审核"**(2026-11-10 用户确认 A 口径):MES 审核仍立刻记账,但那是临时值,
   下一轮同步以金蝶为准抹平;**调拨单/盘点单不在转ERP 白名单里,目前对库存完全无效**;
   ② `v_stock_balance`(库存状况表/首页现存量TOP/流程看板)仍是**流水口径**,与 `kucun` 数额不同,
   对账时别拿它当"库存数量"。
5. **MES 不做库存「数量」校验(2026-11-26 用户口径)**:出库不足、弃审/作废冲回为负,一律
   **放行 + `log.warn` 留痕**(`-Dmes.stock.guard.issue=true` / `-Dmes.stock.guard.reverse=true` 可恢复),
   因为真实库存以金蝶为准。**不要再加回"不足就拒绝"的硬闸** —— 它会把「已审核但未转ERP」的单据焊死:
   同步把 `kucun.yl` 抹成 0 ⇒ 弃审冲回为负 ⇒ 既推不了金蝶也删不掉(实例 `PI-2026-11-0169`,
   报错"库存已被消耗"其实是同步抹平的误报)。仓库档案必须存在、整笔事务回滚这两条仍保留。
   口径与代价见 `docs/development/金蝶库存同步-以金蝶为准.md`「2026-11-26 口径修订」。

### 2.5 采购链四单字段基线(2026-10-03 起)

**唯一基线 = `docs/development/采购链四单字段与显示字段.md`** —— 登记**送料暂收单 `QC_RECV` /
来料检验单 `QC_INSP` / 暂收退回单 `QC_RETURN` / 采购入库单 `PURCHASE_IN`** 的「字段名 · 显示名 ·
顺序 · 参照源 · 可见性」。

1. **拉取云端仓库更新后必看这份**:先跑回归闸
   `cd tools && java -cp lib/mssql-jdbc.jar verify/FourDocAudit.java HSDZ_MES`(测试账套传 `HSDZ_MES_TEST`)——
   逐面板比对现役 `yj_field` 与基线快照 `tools/fourdoc-baseline.tsv`,全 0 才 `[PASS]`。
   `[FAIL]` 或 `DbSync` 重放过历史脚本后,按该文档 §8 重跑取证并 `git diff` 该文档:**无 diff** = 四单未变;
   **有 diff** = 逐条确认是有意改动还是回归,有意则连同迁移脚本提交,意外则回退并排查。
   ⚠ 2026-10-05 就是"整链重放 79 条历史脚本"把四单盖回上一代登记(参照源越界、`QC_RECV` 少 10 行、
   隐藏列全被翻开),而当时的顺序核验汇总依然全绿 —— **只有基线比对 / 文档 diff 抓得住**;
   回正脚本 `tools/migrate-fourdoc-baseline-restore-20261008.sql`(配套
   `migrate-fourdoc-bloodline-cols-20261008.sql` 补回被链外操作弄丢的物理列)。
2. **改动这四单任何字段的任务**:先读该文档,改完必须回写(重跑生成脚本,不得手改文档),
   同批重跑 `node tools/archive/_gen-fourdoc-restore.mjs` 刷新 ①回正脚本 ②`tools/fourdoc-baseline.tsv`,
   并单独一个 commit;`§四 顺序核验汇总` 必须 12/12 全 ✅。
3. **顺序口径(别凭印象推)**:
   - 表单页表头 = `place` 含 `header`,**或恰为 `query`** 的全部字段,按 `seq` 升序(同 `seq` 按 `yj_field.id`);
     `query,detail` 的字段**不进表头**;
   - 列表页明细表格列 = `place` 含 `detail` 且 `visible=1` 且 `hidden=0`,按 `seq` 升序。
4. 改**参照源**按该文档 §5 核对:`ref_field` 取的是**目标面板的字段名(label)**而不是物理列名
   (例:参照 `QC_RECV` 写 `单号`,不是 `单据编号`);批量 UPDATE 必须带窄条件 + 行数守卫 +
   末尾「越界数 = 0」自检 —— 2026-09-24 的 `migrate-sl-supplier-ref.sql` 就是行内注释吞掉同行筛选条件,
   把两个面板每行字段的参照源刷成了 GFDA。

### 2.6 部署与台账

1. **部署默认增量**(2026-10-25 修订,取代 2026-09-14 的「默认全量」):**服务器已在生产、有真实业务数据**
   ⇒ 常规更新一律「增量迁移 + 换 jar」,入口 `deploy-production.bat`(内部转 `deploy-incremental.bat`,
   先 `CHECK` 只读体检 → 再 `GO`),**禁止默认全量恢复**。
   - macOS / 当前主用工具链 = `deploy/winrm/deploy_src.py`(拉取 → 构建 → 备份 → 换 jar → 重启;
     `--app-only` 只换 jar,`--check` 只体检)。**它不跑 SQL**,迁移必须另跑
     `deploy/winrm/run_migrations.py`。
   - 🔴 **`--ref` 取的是「远端」提交,不是本地工作区**:本地提交没 push 时,
     `deploy_src.py --ref HEAD` 部上去的仍是**旧的 origin/main**(2026-11-18 实际踩到:
     09:50 那次部署没带上刚写完的过滤逻辑,用户复测后仍复现,误判成"修了没用")。
     **铁律:部署前先 `git push`,再用 `--ref <已推送的 SHA>`**,并在部署输出里核对
     `chunk assets/index-*.js` 是否变化(同名 = 前端没更新,先怀疑 ref 不对)。
   - **全量恢复**只允许三种场景:①首次安装空服务器;②演示/演练环境;③**明确确认「服务器现有数据可整库丢弃」**的重建。
     走全量时 `deploy-all.bat GO` / `GO DB` **必须带 `CONFIRM-FULL-REPLACE`**,否则脚本一开始即
     `RESULT: FAIL-FULL-REPLACE-NOT-CONFIRMED` 退出,不停应用、不动库;`GO APP`(只换 jar)不受限。
   - **仅当确实要走全量**才适用前置清理(增量部署**不需要**清本地研发数据,也不要用本地库覆盖服务器):
     - **🔴 打包/出备份前必须确认「研发管理模块没有数据」**(2026-10-17 用户口径):研发区(`RD_*`)
       是演示与批量造数最多的地方,全量恢复会把它们连审批留痕一起带进正式账。自查必须 `[PASS]`:
       `cd tools` → `java -Dstdout.encoding=UTF-8 -cp lib/mssql-jdbc.jar verify/RdAreaEmptyAudit.java HSDZ_MES`
       (顺手把 `HSDZ_MES_TEST` 也跑一遍);清理入口
       `YINJIA_SQL_DB=HSDZ_MES_TEST java -cp lib/mssql-jdbc.jar DbSync.java run cleanup-rd-testledger-20261016.sql`
       (该脚本自带库名硬闸门,**只允许在测试账套执行**)。
       ⚠ 保留项别顺手清:`rd_sinter_tolerance`(烧结公差标准库)、`rd_sample_no_*`(已下架面板留档)、
       `rd_dev_task_bak_*`、`yj_share_file` / `yj_share_file_cat`(共享文件库=真实资料)、号池 `s_allno`。
     - 本地库里其余测试数据按「全量前清空」处理(当前无现成脚本,按 `migrate-golive-cleanup.sql` 的思路
       现场判断,勿凭空引用已不存在的脚本);
     - 备份必须在部署当时新打(`BACKUP DATABASE ... WITH FORMAT, INIT`),**禁止**拿 `deploy/` 里的历史 `.bak`。
   - 两种路线都必须:**先 `CHECK` 再 `GO`**,失败按 `RESULT: FAIL-*` 停手,**不要**图快重跑整包。
2. **部署必须记账(2026-11-01 起,不可豁免)**:每次部署(含只换 jar / 跑迁移 / 回滚)都要在
   **`deploy/部署台账.md`**(append-only,「服务器跑到哪一版」的唯一答案)追加一行 + 一节详细记录,必填
   **三条指纹**(`app.jar` SHA256 / 前端入口 `index-*.js` / `yj_schema_log` 行数)、迁移条数、
   **所有被剔除的脚本及理由**、验收证据、回滚点(`.bak` 全名 + 旧 jar 名)。
   只写"部署完成"或只写"预期值"都不算记录;台账里的数字必须能被服务器命令复核。
   格式见 `docs/development/部署记录规范.md`,执行手册见 `deploy/部署说明.md`。

### 2.7 Git 提交

每次任务修改完成,**必须创建独立 commit**(方便追踪与回滚)。

1. **单任务单提交**:一个任务(功能/修复/文档/迁移)一个 commit;中途的一次性探针/临时脚本属任务产物,
   放 `tools/archive/`(以 `_` 开头)一并提交;`tools/` 根层只留迁移链与正式工具(分类见 `tools/README.md`)。
2. **消息格式** `<type>: <中文摘要>`,type ∈ `feat`/`fix`/`docs`/`refactor`/`chore`/`db`/`i18n`;
   摘要写清任务内容,如 `feat: 参照字段双模(≤20下拉/>20弹窗)`。
3. **提交前检查**:① `git status` 确认只含本次任务文件;② 敏感信息不入库(`.env`、AK/密码 ——
   提交前 `git grep` 扫一次);③ 涉代码改动先 `npm run build` / `mvn package` 通过;
   ④ 涉数据库改动确认幂等脚本已执行验证。
4. **本地工作区干净才能换任务**:一个任务 commit 后才开始下一个(推不推送不限)。
5. **推送前先对齐远端**(`git fetch` 看是否落后;落后先 rebase/merge,有冲突按任务处理并单独提交);
   **禁止 `--force` / `--force-with-lease` 覆盖远端**(2026-09-16 曾被强推替换过一批提交);
   推送后按四单规则跑一次回归闸。

---

## 3. 环境与服务(开发机)

**环境前提:JDK 25**(`backend/pom.xml` = `<java.version>25</java.version>`,class major 69)。
仓库脚本一律**优先取 `JAVA_HOME`**;Windows 再探测 `C:\Program Files\Java\jdk-25` 等,macOS 用
`~/.local/jdk/home`。**新写脚本沿用这套探测,不要写死路径**。环境沿革与排障(如 `mvn` 报
「不支持发行版本 25」)见 `docs/development/环境与数据库.md`「开发机环境」。

改完**要看效果**的活儿(界面/版面/交互/导出),先确认开发机服务在跑,**没开就一并开**;
纯只读排查(看代码/查库)不必起服务。

| 用途 | 命令 | 地址 |
|---|---|---|
| 后端(正式账套 `HSDZ_MES`) | `tools/scripts/start-prod.ps1` | http://127.0.0.1:8090 |
| 前端热更(改完即刷) | `frontend/start-vite.bat` | http://localhost:5173 |

- `start-prod.ps1` **自身幂等**:8090 已在跑就只打印「正式实例已在运行」并 exit 0,`-Stop` 才停 ——
  「没开就开、开着就跳过」不需要额外判断。
- **收尾时服务保持运行,不要停**(用户常要立刻看效果);汇报里给 URL 并注明「服务是我起的」。
  起长驻进程别阻塞流程;**不要重启已在跑的服务**(会打断用户正在看的会话)。
- 🔴 **前端改动「在哪个地址生效」要分清**:`5173`(vite) = 源码即时生效;`8090` 是
  `java -jar target/yinjia-mes-backend-0.1.0.jar`,前端是打包进 jar 的 `BOOT-INF/classes/static`
  —— **源码改了它不会变**。用户报「面板数据是空的 / 保存后还是空的」而库里明明有数据时,
  先查他看的是哪一版:`node tools/archive/_probe-qc-insp-carry/_q-served-build.mjs http://127.0.0.1:8090 --api`。
- 让 8090 用上新前端:`npm run build` → 同步 `backend/src/main/resources/static` → 停 8090 →
  `jar uf target/yinjia-mes-backend-0.1.0.jar -C <stage> BOOT-INF` → 重启。纯前端改动**同时要提交**
  `backend/src/main/resources/static`(仓库跟踪它,是部署包的前端来源,按习惯单独一个
  `chore: 前端静态产物同步(...)` 提交)。
- 🔴 **后端 class 更隐蔽,「下架类迁移」必踩**:执行了下架/删表迁移后,**正在跑的旧 jar 里代码还在查
  那张表** ⇒ 接口 500 `Invalid object name 'dbo.xxx'`,界面表现是「某一段整片空白」,而源码与数据库
  两头看都对 ⇒ 极易误判成"代码丢了/被回退"。判据只有一条:**扫现役 jar**
  `java -Dstdout.encoding=UTF-8 tools/archive/_wo-trace-500-20261016/_JarClassScan.java`(必须 `[PASS]`)。
  修法:停 → 重打包 → 起(`tools/scripts/rebuild-prod.ps1`);只改后端 class 时用 `jar uf` 只覆盖
  `BOOT-INF/classes`(排除 `static`),前端一字节不动。事故全过程见
  `tools/archive/_wo-trace-500-20261016/README.md`(踩坑台账 G12)。

---

## 4. 界面验证一律用 ego 浏览器(2026-11-06 起)

用户口径:「以后测试和点击都默认在 ego 浏览器上操作」。

- **看效果 / 点击 / 填表 / 走流程 / 截图取证** ⇒ 先 `skill('ego-browser')`,用
  `.dsh/skills/ego-browser-default/SKILL.md` 那套固定写法(`taskSpace` + `page.goto` +
  截图前 `setWindowBounds normal`);**不要**让用户自己点,也不要用 curl 假装点了 UI。
- **证据要可复跑**:脚本写 `_scratch/ego-<目标>-<时间>/round-NN.mjs`(每轮新文件,不覆盖),
  结束后 `task.finish({ keep: [] })`;脚本与截图拷进 `tools/archive/_<任务>-<日期>/` 随任务提交。
- **地址优先级**:先 `5173`(vite,源码即时生效),再看 `8090`(jar 内 static)。登录工厂 `YJ` = 正式库、
  `YJ_TEST` = 测试库(接口里直接传库名如 `HSDZ_MES_TEST` 会静默落回正式库)。
- 只读排查(看代码 / 查库 / 算哈希)不需要开浏览器。
- **验证取值方式**见 §5 ⑥(读数读值):本次翻车最多的就是"选择器命中错元素 / 读错节点"。

---

## 5. 高频错误铁律(2026-11-18 汇总,均来自真实翻车)

### ① 元数据:**label ≠ 物理列名**,一律从 `yj_field` 取 `col_name`

| label(纸面/数据键) | 物理列 | 踩坑代价 |
|---|---|---|
| 表单审核人 | `备用1` | 按 label 拼 `SET [表单审核人]` → 列名无效,被 try/catch **静默吞掉**,表现为"审批通过但纸面还是空" |
| 审核人(组装/炭棒) | `备用3` | 同上 |
| 表单管理人(出货检验计划) | `管理人` | 查库按 label 查 → 查出空表,误判"没数据" |
| 主要性能描述 | `特殊性能描述` | 种库步骤 `COL_LENGTH` 判错列 → 0 条入账 |

- 写库/建字段/迁移取列名,一律 `def.byLabel("X").col()`(后端)或先查
  `SELECT col_name FROM yj_field WHERE panel_code=? AND label=?`;`SET [label]` 这种写法禁止出现。
- 包了 `try/catch` 的写库动作,失败必须 `log.warn` 带**面板 / 单号 / 列 / 异常**四件事,
  否则"静默失败"会被当成功交付。

### ② 只改元数据不改渲染层 = 白改

字段 `data_type` 改成「标准库」后界面仍是纯输入框、没有「⧉ 标准库维护」——
渲染层按**配置里的 `type`** 决定控件,元数据只提供候选。
⇒ 改控件形态要**两处同改**:`yj_field.data_type/dict_sql` + 前端 config `type`;改完必须 ego 实测看到控件变了。

### ③ 虚拟字段会覆盖表内值

已审单纸面「审核人」显示 `admin`(账号)而库里是姓名,根因是 `QueryService` 默认用
`yj_doc_status.shr` 覆盖纸面「审核人」。
⇒ 新加"纸面签名格"必须确认是否需要进 `isTwoLevelSignPanel()` 例外;同理 `ButtonService.save()` 会
`body.remove("审核人")`,叫这个名字的字段收不到值。

### ④ 前端"自动带入"监视器会覆盖库值

库已是「柴善银」、界面显示「系统管理员」,根因是 `PanelxList.EDITOR_STAMP_FIELDS` 每次打开草稿
把当前登录人写进纸面。
⇒ 改"固定值"要同时清三处:**前端 stamp 监视器、后端 `putEditorCols`、保存末尾那段 `UPDATE`**。
三处缺一,界面对了库里也会被改回。

### ⑤ 迁移脚本:五个必查项

1. **批编译期列名**:`IF COL_LENGTH(...) IS NOT NULL BEGIN ... END` **挡不住**列名解析(列不存在照样 207)
   ⇒ 必须 `sp_executesql` **动态拼串**。
2. **两账套 schema 不同步**:测试库可能缺列/缺面板 ⇒ 自检写**三态**(不存在=提示跳过 /
   存在但没改成功=RAISERROR / 成功=通过),不要一刀切。
3. **编码列长度**:`yj_std_lib.item_code` 只有 **60 字** —— 长正文塞进去报 8152 截断;
   正文只进 `content`,编码用序号(`PF0001…`)。
4. **注释里的斜杠加双星**:写 `/**某字段**` 会形成嵌套注释 ⇒ `Missing end comment mark`。
5. **改了脚本字节就要重跑**(幂等对齐哈希,见 §2.3 第 3 条)。

### ⑥ 验证铁律:**读数读值**,不要读文本节点

一次会话因此**误判 3 次、白跑 3 次部署**:

- `el-input` / `textarea` 的**值不进 `innerText`** ⇒ 用 `innerText` 判断"有没有值"永远是空。
  **验表单值读控件 `value`**(或 `.el-input__inner` 的 value)。
- 同名文案在页面**多处存在**(列表表头 vs 纸面格)⇒ `body.indexOf('字段名')` 会读到列表。
  **先限定容器再取**(纸面 `[class*="rsp-"]` / `.approval-sheet`,列表另算)。
- 选择器要认**组件族**:`DocSheet` 用 `.as-*`(立项申请/实施计划),`RecordSheetPanels` 用
  `.rs-*` / `rsp-*`(产品文件/记录表)。用错族得到 0 元素,却容易被当成"功能没出来"。
- 报告"没生效"之前,先证明选择器命中了正确元素(打印命中数量 + `outerHTML` 片段)。

### ⑦ 并发仓库:禁止整文件覆盖

`git checkout <my-commit> -- <file>` 会把**别人并发提交**的改动抹掉(实测抹掉 `INSP_FREQ_OQC`,4 条守卫变红)。
⇒ 冲突时**只看差异、只搬自己的 hunk**;`git checkout <ref> -- <file>` 仅在"确认该文件只有我改过"时用
(判断:`git diff origin/main --stat -- <file>`)。
`git push` 被拒 ⇒ 先 `add/commit` 再 `pull --rebase`(有未提交改动时 rebase 直接拒绝);
`git commit -m` 里不要放反引号、尖括号标签、`$()`(会被 shell 吞),一律 `git commit -F <文件>`。

### ⑧ 守卫测试自己也会错

- `vue.indexOf('.x {')` 会先命中 `.parent .x {` ⇒ 断言假红。匹配整条规则用 `'\n' + selector + ' {'`,
  断言配置片段配 `assert count === 1`。
- 同一段配置可能在文件里出现多次(如 4 行的 `info: [...]`)⇒ 替换锚点必须带**唯一上下文**
  (`staticTitle` / `panelCode` 那几行)。
- 用 Python heredoc 改文件时,连续多个单引号、中文箭头等会把字符串截断 ⇒ 断言块用三引号或双引号;
  改完立刻 `node -e "import(...)"` 或 `grep` 复核落盘内容。

### ⑨ 造数与清理

验证"审批后才写入"这类链路,允许在**空白面板**造单,但必须:选 0 单据的面板 → 走完整流程 →
查库取证 → **立即删干净**(head / detail / status / trail 四张)。
造数前记录本轮单号,交付时贴"已清理"的行数证据。

### ⑩ 布局类缺陷:别只改数据

实施计划「测试方案」长文本压住下一行,根因是 `.as-sub { flex:1; min-height:0 }` 等分固定行高、
文本无溢出约束。
⇒ 纸面格子一律**按内容自然高度**(`flex:0 0 auto` + 合理 `min-height`),行容器用 `min-height`
而非固定 `height`;修完用**注入长文本**实测(把等长原文写进 DOM 再量 boundingBox),不要只依赖短内容截图。

### ⑪ 菜单名/位置不对 = `yj_menu_node` 覆盖行,不是迁移没跑

左栏 = 代码基线 `frontend/src/business/menus.js` **+** 覆盖表 `yj_menu_node`
(`business/menuOverrides.js` 合并,**有覆盖行就以覆盖行为准**)。「系统管理平台 · 菜单设计」保存走
`MenuNodeService.replaceAll` 的**整表替换** ⇒ 保存过一次,就把当时整棵树的名字/上级/顺序全钉进库,
**此后代码里搬菜单、改菜单名,界面一律不变**(迁移脚本跑得再对也没用)。

- 判据:纸面标题 / 权限页分组错 → 查 `yj_panel.panel_name / module_group`;左栏名称或位置错 → 查
  `yj_menu_node`(`GET /api/sys/menu/nodes` 与 `menus.js` 逐节点比,漂移数应 0)。
- 修法:改/删那几行覆盖(整表 POST 回写,或 `POST /api/sys/menu/reset` 清空 = 全按代码基线),
  别去翻 `tools/*.sql` 找"没跑的脚本"。
- 现场实例(2026-12-01):2026-11-23 09:41 保存快照(226 行),把 `QC_TC_IN` 钉在
  智能供应链>采购管理>单据、名「特采单」;迁移早跑过(`yj_panel` 已是 不合格品处理单(来料)/品质管理)。
  同批还残留 生产领料单→材料出库单 等 6 处。取证/复跑:`tools/archive/_menu-override-audit-20261201/`。

### ⑫ 生产库不许跑「裸 `DbSync` sync」= 整链重放,会删业务数据(2026-12-09 实发)

`DbSync` sync 对「记账哈希 ≠ 当前文件」的脚本**逐条重放**;本仓库存量 680 条这种脚本,
其中 **16 个含 `DROP TABLE` 在册表**(`yj_form_approval`/`qc_insp*`/`qc_return*`/`inh`/`outh`/
`wo_process_line`/`yj_supplier_account`/`erp_stock_snapshot` …)。链条**中途失败会停**,但停之前
跑过的已经生效。

- 事故:2026-12-09 13:32 生产服务器两个账套各跑了一次裸 sync → 重放 16 条(链首到 `_bs_part2_meta.sql`)
  → `migrate-approval-flow.sql` 那句**无条件 `DROP TABLE yj_form_approval`** 把审批留痕连数据删了
  并重建为**旧结构(无 `self_audit`)** ⇒ 之后所有审批动作 `207 列名 'self_audit' 无效`;
  重放到 `_bs_part3_data.sql` 才失败中止,否则会一路删到 `qc_insp`/`inh`/`outh`。
- 现状判断:`yj_schema_log` 里同一秒连着十几条 `applied_at` + 关键表 `sys.tables.create_date` = 今天 ⇒
  有人整链重放并把结构打回旧版(**记账说"已执行"不算数**,要拿 `sys.columns` / `sys.tables.create_date` 复核)。
- 正确做法:**只跑要跑的那几条** `DbSync.java run <脚本名>`;只想对齐哈希 → `DbSync.java baseline`;
  真要整体重放 → 先备份 + 显式 `YINJIA_DBSYNC_ALLOW_BULK=1`。
- 已加的闸门:`tools/DbSync.java` sync 模式一次要跑 **>20 条**直接 `exit 4` 并列出清单
  (部署链 `run 榜单 → baseline → 裸 sync 空转` 的顺序不受影响);
  `tools/migrate-approval-flow.sql` 已改成幂等建表(`IF OBJECT_ID(...) IS NULL`),不再无条件 DROP。
- 事故全过程 / 取证 / 审批留痕回灌脚本:`tools/archive/_approval-trail-recover-20261209/`。

### ⑬ 手编 class 打补丁(没 maven 时)**:`javac` 必须带 `-parameters`**

现场无 maven、只能 `javac` 单文件 + `jar uf` 补丁时,**漏 `-parameters` 会让所有 `@RequestParam` 接口 400**:
`{"code":400,"message":"Name for argument of type [java.lang.String] not specified…Ensure that the compiler
uses the '-parameters' flag."}`。症状极像"面板没数据 / 前端没生效"(左栏 0 条、控制台只有一条 400),
实际是编译参数问题。判据:`curl /api/px/getPanelConfig?panelCode=PU_ORDER` 直接 400 且正文要 `-parameters`。
⇒ 补丁命令固定写 `javac -parameters -encoding UTF-8 -cp "target/classes;<BOOT-INF/lib 里解出来的 jar>"`;
且 **`jar uf` 前必须先停 8090**(jar 被占用 ⇒ `FileSystemException …另一个程序正在使用此文件`)。


---

## 6. 文档索引(唯一一份)

| 主题 | 文档 |
|---|---|
| 术语 / 翻译分层 | `GLOSSARY.md`、`docs/adr/0001-dictionary-only-translation.md` |
| 数据库规范 / 表清单 / 在册台账 | `docs/development/数据库规范.md`、`docs/development/数据库表清单.md`、`tools/db-inuse-tables.txt` |
| 代码规范与防臃肿(A 分层/B 契约/C 文件红线/D 反复制/E 技术债/F 自动化) | `docs/development/代码规范与防臃肿.md`(新代码必须满足,违背即未完成) |
| 环境与数据库 / 测试库 / 开发机环境 | `docs/development/环境与数据库.md` |
| 部署记录规范 / 执行手册 / 台账 | `docs/development/部署记录规范.md`、`deploy/部署说明.md`、`deploy/部署台账.md` |
| 库存批次追溯 / 金蝶库存同步 | `docs/development/上线前必验-库存批次追溯.md`、`docs/development/金蝶库存同步-以金蝶为准.md` |
| 金蝶订单同步**行 id 契约**(明细行 identity id 是 `form_flow_link.source_line_key` 与 `bl_pu_label.采购订单行id` 的唯一锚点 ⇒ 同步只许按「单据编号+行号」UPDATE 保 id,**禁止整单删插**;回归脚本 `deploy/_test-lineupsert-20261116.mjs`、存量回填 `tools/migrate-erp-linekey-repair-20261116.sql`) | `docs/development/金蝶订单同步-行id稳定与下游占用.md` |
| 采购链四单字段基线 | `docs/development/采购链四单字段与显示字段.md` |
| **来料检验单「跳检审核」+ 明细「不合格率 / 是否全部入库」**(**2026-12-09** 用户口径:「加一个跳检审核按钮,可以不输入合格数量,直接审核全部到采购入库单里面去……为了处理生产加急的问题」/「加一个不合格率,带到采购入库单那边过去,不合格率不是为了退货……基本上是全部入库的」;追问确认:不合格率 = 明细行自动算,并加行字段「是否全部入库」是=全收、否=不良走退料):`ButtonService.skipInspectionAudit` 把整单所有行写成 `是否全部入库=是` 再走**同一条** `audit()`;`inspAutoPurchaseIn` 按 `inboundQtyOf`(是⇒送检数量 / 否⇒合格数量)落实收、不合格率随链带入入库行;`inspAutoReturn` 跳过「是」的行;三处「合格数量必填」与数量差异软确认在「是」的行上放行。迁移 `tools/migrate-qc-insp-skip-audit-20261209.sql`(3 列 + 3 个明细字段 + 9 语言译名 + 历史回填,两账套已跑);**默认值是「否」**(保持既有分流,只有真填了不合格数量才需要显式全收) | `docs/development/来料检验-跳检审核与不合格率-20261209.md` |
| **作废「查下游」校验 + 空明细保存护栏**(**2026-12-05** 用户口径:「删除订单要加上这个下游检验、**要查到最下游**」/「空明细护栏从 ASM_BOM/MIX_BOM 推广到**所有单据面板**」/「前端勾选删除补一条剩 0 行不许提交」):`ButtonService.voidDoc→ensureNoLiveDownstream` 沿 `form_flow_link` ACTIVE 链路**逐层递归到最下游**,有活着的下游就 409 拒绝并列出单号;`ButtonService.saveDoc→ensureDetailNotEmptied` 撤掉 `BOM_LINE_GUARD_PANELS` 名单、全单据生效(起因:来料检验单两张空单 `IJ-2026-11-0005`/`IJ-2026-12-0002`,勾选删除删空后仍发保存);前端 `PanelxList` 勾选删除剩 0 行当场拦。取证/复现 `tools/archive/_qcinsp-empty-20261205/` | `docs/development/作废下游校验与空明细护栏-20261205.md` |
| 来料不合格分支改道(**2026-11-28**:特采单正名「不合格品处理单(来料)」;检验数据记录判「不合格」→ 审批通过自动生成处理单 → 两级审批通过回填来料检验单明细「特采」→ 检验单审核按特采分流:是=采购入库/否则=暂收退料;退料单退出中间环节、退料单「特采」字段下线;**2026-12-03** 纸面收紧:不合格品比例按数量自动算 / 申请人改独立可手填字段且提交审批时带入「编制」/ 检验数据记录链接挂到「不良说明」格 / 删产品开发部·销售部两整块会签区) | `docs/development/来料不合格分支改道-不合格品处理单-20261128.md` |
| 采购订单「金蝶已入库/未入库」冻结在旧值(31 天修改窗 + 表头指纹双重过滤;`sync-core.pendingPoNos` 强制补拉「待转ERP」单涉及的订单 + 指纹旁路)⇒ 现场据此重复收料、转ERP 被金蝶以「已经构建了关联关系」拒绝 | `docs/development/采购订单执行量同步-31天窗口冻结-20261126.md` |
| 采购订单行执行量**根治(方案二)**:把金蝶「采购入库单」当触发源(按 modify_time 扫,取 `src_bill_no` 并入 `autoRefreshPos` ⇒ 不受 31 天窗/表头指纹限制),数量仍以金蝶订单行 `in_qty/un_out_qty` 为准;实现 `deploy/inbound-watch.mjs`,水位线 `deploy/state.json:inboundWatchUntil`,`--inbound-window-days` 一次性补扫 | `docs/development/金蝶采购入库单驱动订单行刷新-20261126.md` |
| **生单「占用数量」列 + 双击看占用单据可跳转**(**2026-12-12** 客户口径「要能看到这行被占用多少」/「双击看是哪几张单占着,点单号能跳过去」):两个生单弹窗(`BatchSendDialog` 上下两层 + `GenerateLinesDialog`)在「金蝶未入库」右侧加「占用数量」列,值取 `row.在途占用数量`(`core/selection/orderPending.js#occupiedQtyOf`),**0 显灰「-」、>0 描红**;`@cell-dblclick` 双击有占用的行 → 共用组件 `core/selection/OccupiedDocsDialog.vue` 列出 `占用单据`(`PI-…` 采购入库单 / `SL-…` 送料暂收单),点单号跳那张单 —— **用 `?docNo=` 不用 `?focus=`**(focus 只在本页按单号找下标,跨面板定位不到,见 `panelxDocNoJump.test.js`)。**同时定位到「第 1 行仍显示已完成」的真因 = 仓库 `backend/src/main/resources/static` 自 `ea4848971` 后未重建(整包扫 124 个 js,`占用满`/`在途占用数量` 命中 0 次),用仓库 static 打的 jar 只认「已完成/可加入」;本轮已重建并提交 static** | `docs/development/生单占用数量列与占用单据跳转-20261212.md` |
| 生单界面显示「金蝶已入库/未入库」:生单候选行带 `金蝶已入库数量/金蝶未入库数量`(`PushGenerateHandler.putKingdeeQty`,来源 `bl_pu_order.行已执行/未执行数量`);`剩余 > 金蝶未入库` 标橙提示超收;**只显示不改上限**(超送规则未动)。**2026-12-02 追加**:合单生单选单弹窗(`MergePickDocsDialog`)的「剩余数量」列改显示**金蝶未入库**(金蝶没回传该行才灰斜体+`*`退回显示本系统剩余;`已完成`行不标黄) | `docs/development/生单界面显示金蝶未入库-20261127.md` |
| 转ERP「部分数据已经构建了关联关系」= **金蝶订单行已收满**(不是缺源单行号:补行号只会更精确地挂到满行)+ 本轮三项改动:转ERP 预检与金蝶原文翻译(只预警不拦截)、采购入库批号改推 MES「批次号」(`PURCHASE_IN` 批次号优先/批号兜底)、采购订单行「行号」自动补号 + 推送时按物料兜底定位订单分录。**注意:金蝶只对 `is_batch=true` 的商品吃 `batch_no`(真实账套 61.7%、测试沙箱 0%),且金蝶现存量接口 `batch_no` 恒空** | `docs/development/转ERP关联关系与批次号-20261128.md` |
| 送料浮层「关联单据」可见性(浮层只列批次台账 ⇒ 统一生单/选单/手工建的暂收单看不见;`BatchService.appendOrphanRows` 补合成行)+ 「单据批次号 ≠ 占用批次号」的根因(2026-10-16 日期对齐脚本只改了有「批次号」列的表) | `docs/development/送料浮层-关联单据可见性-20261125.md` |
| 工单排产看板数量口径(三处同源;台账唯一权威键 = 工单行 id) | `docs/development/工单排产看板-本线任务量口径.md` |
| **生单「金蝶行关闭状态」判据 = 已撤回**(**2026-12-05**):曾按 `bl_pu_order.行关闭状态`(金蝶 `close_state=1`)拦生单,当天即**全部回退** —— 实测该字段与「是否收满」**100% 共线**(收满⇒`0`、未收满⇒`1`,480+ 行无一例外;今天新建、一行没收的 `YJ-20261205-03` 九行全是 `1`),**分不出「关闭」与「没收到货」**,拿它拦等价于"没收到货就不许生单"⇒ 现场「所有单都可补 0」。反证:若 `1`=已关闭,则该账套所有未收满行都不能收货,但金蝶里 `YJ-20260924-04` 第6行被 4 张入库单合计收到 1125/1000 是成功下推的。**`close_state` 真实语义仍未确证**(可能反向:0=收满自动关/1=未关闭),确证前不做任何拦截。**唯一保留的修复**:已收满(`已完成` = 金蝶未入库 ≤ 0)的行前端 `capOf()` 必须返回 0 —— 否则订单行按 `overAllowance` 现算出 48000、界面照样能勾(客户截图那行 48000 的真因)。`PI-2026-12-0057` 转ERP 真凶是第1/2行挂在**已超收满**分录(42000/40000、41995/40000),第3行(未入库 34000)本身可推;金蝶整单下推 ⇒ 被拒。**0 迁移** | `docs/development/生单带入金蝶行关闭状态-20261205.md` |
| 工艺清单归档 → 基础数据清单(组装工艺清单→组装物料清单;烧结/X烧结工艺清单→混料物料清单;唯一归档入口 `markArchived`,表 `bs_mix_bom`/面板 `MIX_BOM`)。**2026-12-04 口径**:混料侧改成「**一个产品只有一张**」—— 定位键去掉 `烧结类型`,同一产品多个配方按**最新归档**那张覆盖,归档时顺手把同产品旧清单**作废**(软删留档,行数据不删);`resync` 每产品只回填最新一张;存量重复清单由 `tools/migrate-mix-bom-single-per-product-20261207.sql` 合并;**烧结工艺清单本身(多版本/审批流)不变**。**2026-12-06 补**:混料清单表头 `版本号` ← 烧结单表头版本号(归档入口本来就会写;**存量**由 `tools/migrate-mix-bom-version-20261206.sql` 按来源单号**覆盖**回填;`MixBomService.of()` 在清单版本号为空时按来源单号兜底回查)⇒ 扫码混料纸面「配方版本号」不再空白。**2026-12-08**:组装侧对齐混料 —— 「**一个产品(同工序)只留一张**」:归档写完调 `cancelOtherAsmDocs` 把同产品同工序的其它活清单作废(软删留档),`resync` 组装也改成每产品最近归档那张;存量 `tools/migrate-asm-bom-single-per-product-20261208.sql`(正式库作废 10 张 / 测试库 11 张)。**保留的是「扫码领料会选中的那张」** = 未停用 → 默认BOM=是 → 版本号倒序 → 单号倒序(与 `WorkOrderBomService.standardOf` 逐字同序)⇒ **领料取到的 BOM 内容不变**,只是同产品旧版不再并列、不会被误取。另记:组装物料清单**不是金蝶实时同步** —— 金蝶那份是 `tools/migrate-asm-bom-data-full-20261105.sql` 一次性导入(827 张/3640 行,`来源=金蝶BOM引出列表…`),`deploy/sync-core.mjs` 的 `DOCS` 里没有 BOM 类型;业务上新版靠「组装工艺清单归档」回填 | `docs/development/工艺清单归档同步基础数据清单-20261118.md`(§十、§十一)、`docs/development/混料物料清单-版本号带入表头-20261206.md`、`docs/development/组装物料清单-只保留最新一张-20261208.md` |
| 出货检验纸面(表观/功能)批号消失与统一居中(2026-11-25;只读态印批号 + 明细五列居中/18px + 手工换行) | `docs/development/出货检验纸面-批次号消失与统一居中-20261125.md` |
| **送货单「右侧打不全」收口 + 241×140 联单版式**(**2026-12-11**:① 纸比 A4 窄时右边**整块消失且不翻页** —— 抬头 `.info .v{min-width:180px}` 把最小版面撑到 **154mm**,纸宽 <174mm 必裁;加 `@media print and (max-width:700px)` 放开收缩(140mm 纸溢出 +53px → **0**,A4 一字不动)。② 联单纸一直没有版式(选「241×140 联单」只换页框)⇒ 新增 `PU_SHEET_LIAN_DAN_CSS` 压缩档(抬头单行化/行表紧排/正文仍 12px/续页不劈行),送货单+合单+采购订单联单档实测 **1 页 241×140mm**,12 行自然续第 2 张。③「糊」没动:12px+1.5px 纯黑已是 180~200dpi 下限,还糊查旧构建/草稿模式/低 dpi 机) | `docs/development/送货单联单版式与窄纸兜底-20261211.md` |
| **检验报告(QC_INSP_REC)长文本换行与打印**(**2026-12-03**:检验方法 单行 input → 多行 textarea(autosize 1~20),检测标准上限 6→20 行;每格 `.qr-print-only` 打印文字层,打印时隐藏控件/占位符、按内容换行印全文、行不跨页;`qcInspRecColumns.test.js` 钉死。**改纸面之前先看「以后改这里」表**) | `docs/development/检验报告-长文本换行与打印-20261203.md` |
| **检验报告「检验人」= 提交审批的人、默认留空**(**2026-12-15** 用户口径「谁提交审核谁是检验人，默认留空」):`QC_INSP_REC` / `QC_SELF_INSP_REC` 建单(含自动生单)不再写检验人、`docDefaults` 删除两张报告的 `LOCKED_PERSON` 登记、`ButtonService.save()` 剥离「检验人」入参;唯一写入点 = `doSubmitApproval → writeInspectorOnSubmit`(提交人姓名,换人重提覆盖,弃审不清);纸面空值不再显示假占位。**0 迁移** | `docs/development/检验报告-检验人按提交审批人回填-20261215.md` |
| **自制物料检验 → 检验数据记录（自制） → 产成品入库**(**2026-12-04**:自制料录入保存后**自动出 1 张** `QC_SELF_INSP_REC`/`ZZJY`(主批次一张,失败不影响录入、下次保存幂等补);检验项按材料名从来料检验要求(系列)带入(材料名可填物料编码:先按名称、再按编码解析);审批通过 合格数量>0 → `FINISH_IN` 草稿(业务类型=其他入库/入库类别=自制加工入库/批号=主批次/备注带来源),检验结论=不合格 → `QC_BHZ` 草稿;弃审联动作废两张草稿;纸面复用 `QcInspRecSheet` 的 `variant=self`;**独立只读「待检验目录（自制）」`QC_SELF_CATALOG`(视图 `v_qc_self_catalog`,一行=一张仍在检验中的记录,不污染来料目录)**) | `docs/development/自制物料检验与入库-20261204.md` |
| **待检验目录（自制）改单据式纸张目录 + 检验数据记录明细表（自制）**(**2026-12-05**:参照来料 `QC_CATALOG` / `QC_INSP_REC_DETAIL` 实现,**来料对象零改动** ①目录改 `mode=doc`+`singleDoc`(头表 `qc_self_catalog` 1 行 `ZJML-…`,明细仍用只读视图、零同步),纸面 `QcSelfCatalogSheet` = 类别归块 / 两项单号链接 / 查询=本单行内定位 / 整张打印 / 导 Excel;**不设「完成检验」**——记录审批通过即完成,行自动消失、弃审自动回来;前后端都进 `READONLY_PANELS` ②新增平表 `QC_SELF_INSP_REC_DETAIL`(视图 `v_qc_self_insp_rec_detail`,一行=一条 ZZJY,摊平 来源制程记录/子批次/三数量/结论/入库单/不合格单/单据状态),单号可跳 `QC_SELF_INSP_REC` 与 `/rd/selfmadeEntry`;契约 `qcSelfRecDetail.js` ③`PanelxList` 只**新增**分支/函数,来料渲染与动作一行未改) | `docs/development/待检验目录（自制）-参照来料目录实现方案-20261205.md`、`docs/development/检验数据记录明细表（自制）-参照来料明细表实现方案-20261205.md` |
| **质量单据长文本显示/打印审计**(**2026-12-04**:出厂检验报告、出货检验功能/表观、检验委托单、质量单据 8 张+来料处理单的章节正文/抬头仍是单行 input 或固定行 textarea ⇒ 网页看不全、**草稿打印截断**;首件/巡线为低-中风险;来料检验单等走 doc-print 纯文本无此问题。**修之前先看 §4 优先级与验收口径**) | `docs/development/质量单据-长文本显示与打印审计-20261204.md` |
| **批次号改「日期-序号」并按物料取号**(**2026-12-15** 用户口径「采购订单生单和打印的批次号改为:**日期-01**。根据**不同物料编码**来识别,不同物料可以是相同的批次号。如果一个料早上来一次第一次就是 -01,第二次就是 -02 以此类推」):号形 `yyyyMMdd-NN`,流水键 = **(物料编码, 日期)**(不同物料各自从 01 开始 ⇒ 同一天可以是同一个号);号池新增表 `yj_batch_no_seq`,**材料码打印与采购订单生单共用一个池**(打印即占用、生单沿用未打印量现取号);号**落明细行**,**单头只在「整单只有一个物料」时带**(多物料单头留空 —— 用户确认「明细行带批次号,单头不带」;⚠ 判据是**物料只有一个**,不是"号只有一个":不同物料同号时单头照样空);下游逐行继承(暂收→检验→入库/退回);`syncBatchNo` 由「头行一致(拿单头盖全行)」改成**只补空、不覆盖**;前端三个对话框去掉单头批次号输入框、改为行上预告号,**一张单可以带多个号 ⇒ 不再按号拆单**。历史号(20260921 / WR-20261019)原样保留。**2026-12-16 修订(当日两轮,最终口径)**:① 分组键 = **订单行键 + 已打印批号**、暂收→检验合并键 = **物料 + 批号**(一张暂收单可带多个号,检验/入库逐行继承);② **批号分账**(用户口径最终版「同物料不同批次号是已打印生单的情况下**不能带上未打印的**,**都是已打印是可以生单的**。如勾选三个已打印的同物料不同批次号可以生单,分 3 个明细。但是在这个基础上加上未打印的就不行。如果只是一个物料和一个批次号,就可以未打印取已打印的批次号合并到一个明细里面取」)= `PushGenerateHandler.applyMaterialBatchGroups`:**同物料多批号但全是已打印 ⇒ 放行**(按号各出一条明细行);**同物料多批号 + 该行未打印量 ⇒ 放行(2026-12-22 用户口径「未打印和多个已打印一起生单未打印默认为当天的批次号并且可以修改」):已打印行各按标签号出明细行,未打印量另出一行、用顶部「预填可改」的号(默认当天批次号)**;**同物料恰好 1 个已打印号 ⇒ 未打印量并入这一批**(号取标签号,人工号被覆盖);**无已打印行 ⇒ 未打印量用人工号/现取**。合单生单 `generateMerged` 同口径(单号时未打印行用该号);③ **批次号输入框恢复「预填可改」**(用户口径「先预填这次生单的批次号是多少,可以修改**打印生单都一样**」):`BatchSendDialog` 顶部 / `GenerateLinesDialog` 按单一个输入框,预填服务端预告号、可改、只管未打印量;打印侧本来就有(2026-12-09)。⚠ 曾有一版「弹窗问合并/另取新号」(`askUnprintedMerge` + `mergeUnprintedKeys`)已被本条**整体撤掉**,别再长回来。验证:探针 `tools/archive/_batch-split-20261216/GroupKeyProbe.java` 10 项全 `[PASS]`;测试库实测四场景(`shot-0*.png`,造数+清理脚本同目录,残留 0) | `docs/development/批次号-日期-序号-按物料取号-20261215.md` §七 / §七之二 / §七之三 / §七之五(2026-12-22 修订:混未打印改为放行) |
| **采购订单「打印材料码」批次号改回「整单一个、预填可改」**(**2026-12-09** 用户口径「这个打印要自动取号先预填，还是可以修改的」→ 选整单一个号预填可改;追问「**一张送货单就算一个批次号，跟采购订单无关**」;日期段「就用打印当天」):号形仍是 `yyyyMMdd-NN`、号池仍按 **(物料, 当天)**(不同物料各自从 -01 起 ⇒「同料同天分次送」各得一个号),但**一张单只用一个号**:弹窗顶部恢复**批次号输入框**(后端 `prefBatchNo` 按单内**首个物料**预告、只预告不占号)、**必填可改**、行上只显示不输入,与「送货单打印材料码」同口径;`print()` 新增**撞号闸**(手改的号若已被别的存活打印单用掉 ⇒ 拒);`peekBatchNo` 加「不得低于当天已发出最大号」兜底(手改号会让池落后);`maxIssuedSeq` 序号解析加 `CASE WHEN CHARINDEX('-',…) > 0`(老号是 8 位纯日期,`RIGHT(x,-1)` 会炸);顺带修「勾多行时卡面批次空白」(出纸改逐行取 `lines[].批次号`)。⚠ 上一行「行上逐行取号」**仅打印侧被本条取代**,生单侧不变 | `docs/development/打印材料码-批次号整单一个可预填可改-20261209.md` |
| **质量单据滚动条文本域打印修复**(**2026-12-04**:固定 rows 的 textarea 打印只印可见行+滚动条 ⇒ 打印样式加 `field-sizing: content` 让文本域按内容撑高;DocSheet 纸面由「整张不可分页」改为允许自然分页、章节/部门意见块各自不拆;覆盖质量单据 8 张+来料处理单/首件/出货检验/委托单/出厂报告。**单行长字段(规格型号/检验结论/产品型号/检验依据/地址/产品规格)已改多行域,打印完整;短字段仍单行**) | `docs/development/质量单据-滚动条文本域打印修复-20261204.md` |
| **过程检验单建工单即出单，报工时补首件**（2026-12-14 更新）建生产工单及切单时按《烧结工艺清单》预建首件 `QC_FIRST_INSP`，按《出货检验计划》`1PCS` 预建功能单 `QC_PROC_INSP`。报工审核、审批通过或手机端吸收成功时复查该工单行，清单已维护且无有效首件才补建，跨天不重复，不补功能单。表观仍按末道工序判定。生产看板在路线第一道有已审报工后才提示「待品质检验」。删工单或撤回切单会作废草稿，已审核或审批中则拦截。 | `docs/development/过程检验单-建工单即出单-20261203.md` |
| **看板检验提示改成逐单明细 + 首件/功能分开**(**2026-12-07** 用户口径「提示能不能更加明细，并把这个首件检验和出货检验（功能）分开处理」)：行内提示从一句「待品质检验: 成型」改为**每张没审完的检验单一行**(`成型 · 首件检验 SJ-…（待检验）` / `成型 · 出货检验（功能）ZC-…（待检验）`，**点哪行开哪张**)；环下徽标按检验类型一枚(`首件 待检`/`功能 待检`，环宽 72px 只放得下短名，全称在 title)；看板旧名「制程检验」显示层归一为「出货检验（功能）」(数据键不动)；**缺单工序仍兜底补一行**「成型 · 待检验」，不把缺失吞掉。纯前端 + 纯逻辑 `business/workOrderProgressQc.js`，0 迁移 | `docs/development/看板检验提示-逐单明细-20261207.md` |
| **扫码报工·品质不合格提示(不阻断)**(**2026-12-04**:手机「工序报工」扫码/查完工单后，若该工单行有**已审核**的判不合格检验单(出货检验(功能)/表观/首件，总结论=不合格 或 明细不良>0)，弹一次确认框「是否继续生产？」+ 工单卡常驻橙色提示(带不合格数量与不合格品处理单号/状态)；**只提示不阻断**——报工闸门不引用它，点「继续报工」照常提交，处置仍走不合格品处理单。后端只读深模块 `QcNgNotice`，`/px/workReport/context` 下发 `质检不合格`) | `docs/development/扫码报工-品质不合格提示-20261204.md` |
| 扫码出库批次勾选(**2026-11-28**:生产领料明细页 + 其他领料;批次表可勾选、按勾选顺序自动填数量、`PC0000` 固定排最上;纯逻辑 `business/batchAlloc.js`) | `docs/development/扫码出库-批次勾选-PC0000优先-20261128.md` |
| 领料单/退料单纸面加「物料编码」(**2026-12-03** 用户口径「所有打印的领料单和退料单都要在订单号后面都要带有物料编码」:八列 = 订单号 / **物料编码** / 材料名称 / 规格 / 单位 / 请领数量 / 实发数量 / 备注。三条出纸通道同改 —— 打印代理 `deploy/print-agent/print-agent.ps1` v1.2.2、`tools/printing` 源版、浏览器兜底 `print-formats.pickSlipHtml`;取数 `MobilePickController.printPayload` 补 `物料编码`(其他领料/退料 `OtherSlipController` 本来就有)。显式传 7 列 `表头` 的老调用方与《成型配料记录》纸样不动) | `docs/development/领料退料单纸面加物料编码-20261203.md` |
| 销售出库单同步 + 出货单打印(**2026-11-28**:金蝶 `sal_out_bound` 整单增量同步进 `bd_sale_out`/`bl_sale_out`(锚点 `外部数据ID`+`外部指纹`,`是否已转ERP='是'` 挡二次推送、不动 `kucun`);「打印」下拉新增「出货单」= 同一物料一行、批号进备注(`business/shipNote.js`);同步写库前有物理列白名单防护,`sync.mjs` 增 `--types/--window-days`;**2026-12-03**:纸型改 9.5×5.5 英寸(241×140 联单纸、一张 ≤12 行);合并键 = **存货编码 + 计量单位 + 是否赠品**(批次号/仓位/仓库不区分,批次进备注;编码不同=两款货**不许并**);赠品(订单行号 0 / `是否赠品`)单独成行、纸上**不印**「赠品」字样) | `docs/development/销售出库单同步与出货单打印-20261128.md` |
| **手机端只保留「手机扫码」+ 图标首页**(**2026-12-02**:APK/手机浏览器 = 导航只剩手机扫码、落地页 `/m` 图标块首页、抽屉第一屏平铺带图标;电脑端零改动。判定优先级 `?mobile=1|0` > localStorage > 原生壳 > 手机 UA,集中在 `business/mobileMode.js`;菜单裁剪纯逻辑 `business/mobileNav.js`) | `docs/development/手机端只保留手机扫码-图标导航-20261202.md` |
| **仓库管理 = 仓库审核 − 审批/自审**(**2026-12-02**:`ckgl` 面板集合严格照搬 `cksh`(补 12 张、删旧码别名 `PROD_PICK`/`PROD_REPORT`),权限词去掉 `audit`/`selfaudit`、`can_approve` 全 `N`;服务器两账套已执行、本地两库同步;手机端无需另配置(两角色 `MOBILE_*` 授权本就一致)。**待确认**:仓库管理同时拿到了 供应商权限配置 / 供应商采购打印(含 `specapprove`) / 自动打印(`config`) 三项配置权,若不该有需单独摘) | `docs/development/仓库管理对齐仓库审核-20261202.md` |
| 选单弹窗「不能界面翻页」(**2026-12-02**:`/px/voucherFlow/sources` 是「先按单据分页、再在 Java 侧过滤」⇒ 一页 20 张里剔掉未审核/已送完就只剩 15 张,前端用「本页条数<每页条数」判下一页会把列表焊死在第一页。修法:服务端新增 `rawTotalSize`(过滤前候选总张数),选单窗改分页条+跳页、勾选存单据快照跨页不丢、空页自动跳过;`SelectVoucherDialog` 同步改;**同日第二条:状态列改为按行**(`SPAN_COLS` 去掉第 13 列——合并会让组内第一行的「已完成/可加入」盖住整张单,客户口径「显示每一行是否已完成或者可加入,而不是整个单据」)) | `docs/development/选单弹窗翻页-分页口径-20261202.md` |
| 扫码领料「生单按类型只建一张 + 数量口径」(**2026-12-02**:生成工单领料/退料单**扫工单码先选**「组装领料 / 混料领料」,只建选中的那一种(`create/batch`、`generate` 收 `kind`,空=老行为两张;选混料但没混料清单⇒明确报错,不偷偷建组装);生产领料数量框默认=**需求数量**并去掉强制 4 位小数;其他领料/生产退料/其他退料扫物料后数量**默认 0**、不带强制小数;`/create/woStatus` 的「已开单」改为任一种在册 + 多给 `领料类型`/`已开单数`) | `docs/development/扫码领料-生单类型选择与数量口径-20261202.md` |
| 手机扫码「物料码带批号/数量」显示 + 扫到的批次不领标黄(**2026-12-02**:`parseMaterialCode` 多拆第 4 段「每箱数量」;`views/mobile/ScanCodeInfo.vue` 信息条摆出 批号/数量/连带仓库/该批可用,**纯展示不改领料逻辑**;扫到的那批本次不领(别的批次有量)⇒ 批次行标黄 + 黄条提示,判据是纯函数 `business/batchAlloc.skippedScanned`;码里批次在库存查不到也转黄但**不拦**;顺手修掉「回车把事件当批号传」) | `docs/development/手机扫码-物料码批号数量显示与标黄-20261202.md` |
| 转ERP 基本数量 `base_qty` 多单位修正(**2026-12-03**:旧写法按「数量同值推」,多单位商品(kg→g、系数 1000)会少乘系数;改为 单位=基本单位⇒`=数量`、不同⇒`数量×换算系数`、系数缺失⇒**不推**(保存最小集不含 `base_qty`,交金蝶自算)+`log.warn`;涉及 `FINISH_IN`/`MATERIAL_OUT`/`MAT_PICK_RET`) | `docs/development/转ERP基本数量-多单位-20261203.md` |
| **工单排产/生产工单「日期列」显示控制**(**2026-12-04**:两页表头加「日期 15/32」按钮 —— 点一下隐藏/显示日期列,菜单进设置(查看日期范围 + 默认查看天数 1~200,默认 15)。口径:日期列 ≤ 天数原样全出;超过时窗口 = **离今天最近的 N 列**(今天以后不够往前补历史);选了范围只看范围内。偏好按账号存本机 `yj.dayPlanView.<账号>`,与「列设置」共享伪列互不覆盖且给提示。窗口计算 `business/dayPlanView.js` 带单测) | `docs/development/工单排产-日期列显示控制-20261204.md` |
| **生产工单:分页 + 每页渲染**(**2026-12-04**:日期列渲染慢/进入渲染行数过多 ⇒ `WorkOrderList` 改 `el-pagination`(20/50/100/200,默认 50,按账号存 `yj.woListPageSize.<账号>`),**表格只渲染当前页、日排产格子 `row.__dp` 也只给当前页算**(`ensurePageDayCells`+`dpStamp`);数据仍一次进内存 ⇒ 翻页不发请求,跨页勾选(reserve-selection)、导出、欠产汇总仍按 `filtered` 全量。实测 50 行 × 56 列 ≈ 0.6~0.8s 长任务,20 行 ≈ 0.33s;护栏 `workOrderPager.test.js`) | `docs/development/生产工单-分页与每页渲染-20261204.md` |
| **手机端工序报工·按工艺路线列工序**(**2026-12-04**:2026-12-02 给全部路线加了首道「投料」,而存量工单的预排台账是排产时生成的、**没有投料行**(463 行在制都这样)⇒ 页面只按台账列工序时投料选不到,按量流转下「成型」可加工量 = 投料已审报工 = 0 ⇒ **4 道工序一道都报不了**。改为 `ProcessFlow.routeSteps` **以工艺路线列工序**、台账只补线别/状态、`无台账=true` 照常可报工,路线查不到明细退回台账口径;4 道及以上手机端两列排;护栏 `mobileReportRouteOps.test.js`。台账补不补投料行仍是业务决定) | `docs/development/手机端工序报工-按路线列工序-20261204.md` |
| **工艺路线·在用不许改工序**(**2026-12-04**:2026-12-02 给全部路线加首道「投料」把 463 张在制单卡死,根因是**路线被就地改** ⇒ 加硬闸门:路线只要还挂着**未完工**工单(`plang` 未作废/未结案/非生产完工),`保存`工序指纹(工序名·换算率·工序序列)一变就 409、`弃审`/`作废` 直接 409;只改标题/备注(指纹不变)放行;没在用的路线照旧。判据唯一口径 `RouteUsage`;**明细行按 `yj_field.label` 取数**(计划数量换算率/工序序列,按列名读会把"没改"误判成"改了");护栏 `routeUsageGuard.test.js`) | `docs/development/工艺路线-在用不许改工序-20261204.md` |
| **混料记录改成「单据式列表」**(**2026-12-02** 用户口径:「改成单据的记录形式,和合单生单的界面一样。单据作为父行号,每个物料单独为子行。主要是对投料数量做记录」):`WO_MIXING_LIST` 不再走通用报表面板,改静态路由 + 专用页 `core/views/MixRecordList.vue`(定稿 **16 列**:单据级 7 列 `span-method` 纵向合并 + 物料级 9 列,组内一行一个物料,投料数量=实际用量加粗 + 差异;`产品编码`/`行数` 退到单据编号的悬浮提示 —— 18 列在 1264px 内容区会被压成「PL2611180…」);**分页单位从「物料行」改成「单据」**(`GET /api/px/mix/records` → `MixScanService#recordDocs`,组键 `N|单号` / 草稿 `D|工单号#行号`,先分页再取整张单的全部物料;编码与名称都为空的老系统合计占位行剔除);纯逻辑 + 列契约 `business/mixRecordRows.js`;权限仍挂 `WO_MIXING_LIST` 的 view 词。**⚠ 2026-12-06 已被下一条取代(改成纸面 17 列)** | `docs/development/混料记录-单据式列表-20261202.md` |
| **混料记录纸面按图1补齐工艺参数 + 面板改成「左侧单据选择 + 右侧纸面 17 列」**(**2026-12-06** 用户口径:「打印报表的信息要按照图1的要求来,还有扫码混料是否需要对应的做修改」/「现在的混料记录面版的样式和打印报表是一样的」⇒ 选①「面板改成和纸质报表完全一样的 17 列,并左边加单据选择」)。① 开始时间/结束时间/转速/物料水分 = **手机扫码混料提交前手填**(改造前:开始/结束取首笔扫码时间、转速/物料水分`写死空串`),确认人 = **提交账号**(配料人=扫码创建人),配方版本号 = 《混料物料清单》版本号(`bs_mix_bom.版本号`),序号 = 当天第几张自动生;② `wo_mixing_list` 加 5 列 + 面板 5 字段 + 译名(`tools/migrate-mix-record-params-20261206.sql`,`MixScanService.paramCols()` 缺列时降级为旧口径并 warn,不让"没跑迁移"变成"提交不了");③ `MixScanController#doc` 权限放宽为 `WO_MIXING_LIST` 或 `MIX_SCAN` 任一可见;④ `core/views/MixRecordList.vue` 整页重写(左列表 `GET /px/mix/records` → 选中取 `GET /px/mix/doc`;左四+右七列 `rowspan` 整单合并、中间六列一行一个物料,列契约 `business/mixRecordRows.js#MIX_SHEET_COLUMNS`);⑤ 打印代理版面未改,只是那些格子终于有值 | `docs/development/混料记录纸面-工艺参数与确认人-20261206.md` |
| **混料记录「导出」改成「打印」(纸型 A4 横向)**(**2026-12-07** 用户口径:「混料记录不是要导出,而是要打印,打印的大小就是 A4 纸横过来」;同日追问「**为什么打印出来有空行**」):① `core/views/MixRecordList.vue` 工具栏「导出 Excel」→「打印」——`buildMixSlipPayload` + `mixSheetHtml` 走 `printInPage`(全系统唯一的浏览器打印层),**电脑端点一下就在本机出纸**;不派打印站点(站点是手机端「提交即自动打印」的机台代打,工位点一下却从车间出纸会和人对不上,真要改只需换成 `printSlip({kind:'MIX'})`);② 出纸成功 `POST /px/mix/printed` 留痕并就地刷新「打印次数」;③ `/px/mix/printed` 权限放宽为「`WO_MIXING_LIST` view 或 `MIX_SCAN` print」;④ 纸上三处修正:折行由 `break-all` 改 `word-break:normal;overflow-wrap:break-word`(时间不再劈成 `…09:`/`27`、批次号不再劈成 `PL261118000`/`1`)、合并格字号 8pt→7.4pt、**每页不再补满 8 行**(`Math.max(1, 实际行数)`,5 个物料就是 5 行,代理 `Send-MixSheetToPrinter` 同改)、纸型写 `@page{size:A4 landscape}`(自定义 `297mm 210mm` 会被 OneNote/WPS 驱动丢掉、对话框退回「纵向」);⑤ Excel 导出(`sheetAoa` + `xlsx` 引入)按 E1 无死代码**整条删除**(要恢复见该文档 §7) | `docs/development/混料记录-打印替代导出-A4横向-20261207.md` |
| **扫码混料「物料水分」从提交挪到称重提交 + 改必填**(**2026-12-11** 用户口径「这个水分是混完料才能填的,需要修改一下填写位置」/追问「水分应该是必填了」):①「提交本锅」的工艺参数卡只剩 开始/结束时间 + 转速(`MIX_PARAMS` 3 项、`buildSaveDocPayload` 不再带 `物料水分`);② 改到「半成品称重 · 打标」单据页过秤区(`MIX_MOISTURE` + `checkMoisture()`:空=missing / >30=too-long),不填「称重提交」点不亮;③ `SemiPrintService.weigh` 必填校验(**单据上已有值就沿用**,兼容 1.0.42 老 App 的"提交时填";缺列报迁移名)+ 写回 `wo_mixing_list.物料水分`(**整单同值**),`docOf` 回传 `物料水分` 供回填;④ **0 迁移**(列 2026-12-06 已建),纸面/电脑端混料记录/打印代理/「混料完成确认」**零改动** | `docs/development/扫码混料-物料水分改到称重提交-20261211.md` |
| **扫码混料 = 混料 + 半成品称重打标(手机端不再打混料报表)**(**2026-12-06** 用户口径:「现在手机端不用打印报表了,并且把扫码混料和半成品打印合并成扫码混料就行。就是扫工单码,然后扫对应物料码,秤重量。填四个时间,转速的选项。然后点击提交,混料记录那边就要有记录,然后就跳转等待重新成品秤重,打印半成品的标识卡」):① `MobileMixDoc` 删掉 `printSlip`/`doPrint`/打印次数累加,底栏「提交并打印」→「提交」,提交成功 `router.replace` 到 `MOBILE_SEMI_PRINT/doc?docNo=…`;只读页底栏改「去称重 / 打半成品标」;② 菜单删「半成品打印(SEMI_PRINT)」一项,**路由与面板权限保留**、入口挪到「扫码混料」页的「半成品称重 · 打标」卡片;③ 转速改 `el-autocomplete`(候选 `转速选项` = 历史已用值,**可自由输入**)——`el-select` 的 allow-create 实测会吞掉"输入后直接提交"的值;④ 电脑端混料记录纸面/导出、打印代理与 `/px/mix/printed` **都保留**(手机端只是不调)。**注:其中「电脑端可导出」已于 2026-12-07 改成「打印」,见上一行**。**2026-12-07 追加**:半成品标识卡的**补打**挪到「扫码混料 → 已完成单据」每行一个「补打标识卡」按钮(取 `/px/semi/print/doc` 的件、一件一张重出、逐件累加打印次数;没称过件的单给提示不硬打),出纸逻辑抽到 `business/semiLabelPrint.js` **与「半成品称重 · 打标」单据页共用一份**。**2026-12-08 口径修订(用户口径:「这个要包在整个流程里,不要再出现了」)**:「扫码混料」列表页顶那张**「半成品称重 · 打标 / 打开待称重 / 待打标单据」独立入口卡已删除** —— 称重本来就在提交流程里(提交即跳这一单的称重页),事后接着称件/补打落在**已完成每一单的行内**(「去称重 / 打半成品标」+「补打标识卡」;没称过件的单点补打**直接进这一单称重页**,不再给"先去别处"的提示),称重页返回箭头按历史退回(回混料列表) | `docs/development/扫码混料-合并半成品打印与去报表打印-20261206.md`(§7) |
| **混料完成确认 / 混料记录扫码 / 标识卡改版 / 打印类型换标识卡**(**2026-12-07** 用户口径:「手机端加一个混料完成确认面版……点击确认后,列表里面的对应的单据就消失。电脑端的确认人就填入。**不要之前确认人的填入逻辑了**」/「手机端再加一个混料记录扫码面版,通过扫半成品的二维码查询物料编码和物料批次号」/「标识卡……改为第一个是混料编号,第二个才是工单号#行号」/「打印脚本是否也要一并更新。现在打印不需要带报表了,但是要带半成品标识卡」):① `MixScanService.saveDoc` 提交**不再写确认人**(显式置空),新增 `POST /px/mix/confirm` 由「混料完成确认」页把确认人写成当前账号(只从空态写、幂等)+ `GET /px/mix/unconfirmed`(已提交+确认人空,带 件数/已打件数);② 新手机页 `MobileMixConfirm.vue`(`/panelx/list/MOBILE_MIX_CONFIRM`,确认后该行消失)与 `MobileMixQuery.vue`(`/panelx/list/MOBILE_MIX_QUERY`:扫标识卡码 `物料编码\|批次号\|重量` → `GET /px/mix/bySemi` 反查件→混料单→纸面明细);两页都挂 `MIX_SCAN`,取数在 `business/mobileMixApi.js`;③ 标识卡行序改 7 行**混料编号在前、工单号#行号第二行**;④ 打印类型:`PRINT_TYPES` 删 `MIX_SLIP`、加 `SEMI_LABEL`,两套代理新增 `Send-SemiLabelsToPrinter`(一件一页/100×120mm/每张标签自带二维码图),`semiLabelPrint.printPieceLabels` 改成"打印电脑优先、否则本机打印层";⑤ 老单据说明条判据从「确认人为空」改成「保存时间早于 2026-12-06」(确认人不再随提交写)。**2026-12-04 追加**(用户口径「只有提交了的才做记录,没有的没有混料记录」/「确认人和配料人都要是姓名,不是账号」):① `MixScanService#recordDocs` 的 where 加 `标记='Y'` ⇒ **草稿行不再进混料记录**(只留手机端「扫码混料 → 未完成」可继续/撤回,`RECORD_GKEY` 的 `D\|` 分支仅作防撞键保留);② 一切人名列(纸面 `配料人/确认人/创建人`、待确认 `配料人`、混料记录与手机列表的 `操作人`)**一律转姓名** `yj_user.real_name`(查不到退回账号),`confirmDoc` 落库改存**姓名**(账号留 `asp_user2`),历史存账号的单在读取时也能转 | `docs/development/混料完成确认与扫码查询-标识卡改版-20261207.md` |
| **标识卡打印「偶数页出现空页」**(**2026-12-08** 用户报障:「客户反应标识卡打印,偶数页会出现空页的情况」):两条出纸通道都有"一张标签排成两页"的写法,同批修掉 —— ① **打印代理**(主路径,车间标签机)`Send-SemiLabelsToPrinter`(**⚠ 2026-12-07 核实:两份已不逐字一致** —— `deploy/print-agent/` 是真源(1694 行 / v1.2.4),`tools/printing/print-agent.ps1` 是上一代(1379 行、无配置段、停在 v1.2.3);**打包只用 `deploy/print-agent/`**,`make-print-agent-zip.ps1` 默认就指向它):根因是 **System.Drawing 引擎完全按 `DefaultPageSettings.PaperSize` 分页、不看驱动实际纸宽**,绘制尺寸写死名义 100×120mm,驱动纸型与之对不上(自定义纸被驱动丢掉 / 纸型名「100 x 120 mm」≠ 代码拼的 `100x120mm` / 实际纸差几毫米)⇒ 一张标签画完还剩一点纸、引擎多出一页白纸 ⇒ **n 张 = 2n 页,空页全在偶数位**;改法 = 先按尺寸(容差 3mm)认驱动纸型、认不到才自建 + 绘制用本页实际尺寸(`$e.PageSettings.PaperSize`)与可打印区原点(`HardMarginX/Y`)+ **越界分支显式 `$e.HasMorePages = $false`**(只写 `return` 会沿用上轮 `$true` ⇒ 无限续页);② **浏览器兜底** `business/semiLabel.js#semiLabelHtml`:每张无条件 `page-break-after:always`(靠 `:last-child` 抵消)+ 盒高写死 120mm 再叠边框/内边距 ⇒ 末尾多白纸/一张被劈成两页;改法 = 分页只加在 `.lbl:not(:last-child)`、盒高仍毫米写死 + `max-height` 兜底(⚠ **不能用 `height:100%`**,实测标签被压成 189px/宽 1510px)、`break-inside:avoid`。**本机无法复现现场空页**(只有 Print to PDF/XPS,纸型表里没有任何标签纸),现场需看 `agent.log` 新增的 `[标识卡]` 行确认走哪条分支;打印代理是现场独立脚本,**换 jar 不会更新** | `tools/archive/_semi-label-blank-page-20261208/README.md` |
| **半成品称重 = 一件成品、只认电子秤、点一下就提交**(**2026-12-07** 用户口径:「混料完成后,需要重新过秤的,不能手动填数。不是重新加一件,而是得到混料后的成品,称重提交就可以了。直接确认就提交了。只有一件就是混料bom表头的成品」):① `MobileSemiPrintDoc` 删掉重量输入框 +「取秤值」中转 +「称重加一件」+ 自动打印勾选框 → 「成品称重 0/1」+ 整宽「称重提交」(读数稳定才可点,**点一下直接拿秤上实时读数落库并打标识卡**);已称过后不再给按钮,只给「重新过秤」(撤回这一件再称,已被半成品领料领走的不给撤);② 后端 `SemiPrintService.weigh` 加**单件闸门**:已有未作废件即 400「这一单只有一件成品……要重新过秤请先撤回」,序号恒为 1(不再按件数 +1),重量 ≤0 的提示去掉「可手填」;③ 文案 + 译名同批(`en.js` 增 成品称重/称重提交/本单成品/重新过秤/待称重 等,删旧「称重加一件/本件重量/取秤值/手填」);④ **0 迁移、0 结构改动** —— 两账套 `wo_semi_print` 当时都是 0 行,没有「一单多件」历史数据要清洗;标识卡出纸/打印代理/半成品领料/混料记录纸面**都没动**。取证 `tools/archive/_semi-weigh-single-20261207/`(ego 两轮 + 8091 接口探针) | `docs/development/半成品称重-单件成品-20261207.md` |
| **混料记录扫码 · 投料明细补全**(**2026-12-07** 用户报障:「混料记录扫码,投料明细,没有把数据混料记录的明细数据全部显示出来(如比例那些)」):**两条根因漏一条都修不好** —— ① `MobileMixQuery.vue` 只渲染 5 项(名/编号/应投/实投/批次),漏了 `添加比例`/`规格型号`/`单位`/合计;② `MixScanService.semiLookup` 把 `docRows()` 的结果**只挑抬头字段**,`计划用量合计`/`实际用量合计` 没带出去(手机拿到 `undefined`,合计写了也印不出)。改法:前端每行 = 名+编号+规格 + 四个**带标签**字段(自动换行)+ 底部合计;后端 `semiLookup` 补两个 `d.put(...)`;`en.js` 补 应投重量/这一锅没有投料明细。⚠ **版面别用固定列宽表格**:初版六列 grid(`min-width:520px`)在 390px 手机上直接撑出横向滚动,已改可换行字段 —— **手机页交付前必须按 390px 量一次**。守卫 `business/mixQueryDetail.test.js`(5 条,含"不许写死列宽"),取证 `tools/archive/_mix-query-detail-20261207/` | `docs/development/混料记录扫码-投料明细补全-20261207.md` |
| **打印代理走系统代理 ⇒ 轮询间歇性 502**(**2026-12-07**,用户问「打印脚本是否需要更新」):`agent.log` 实证 `[轮询] 取任务失败 … (502) 错误的网关` 每小时多次(17:38/17:45/17:54/17:56),现场表现是"打印有时出、有时要等",而 `/health` 与 8090 全正常 —— 根因是打印电脑开着 **IE/系统代理**(`ProxyEnable=1, ProxyServer=127.0.0.1:7890`),**PS 5.1 的 `Invoke-WebRequest` 默认走它**,代理进程去 MES 服务器也绕了一趟本地代理。修法(两处,缺一无效):① 主进程读完配置后把 `[System.Net.WebRequest]::DefaultWebProxy` 换成空 `WebProxy`;② **轮询是 `Start-Job` 的独立进程、进程级静态量带不过去** —— 实测只改 ① 时重启后 18:03:25 又报一次 502,故把 `useSystemProxy` 传进作业、在作业脚本块最前面**再设一次**。日志要**两行都有**才算生效:`[网络] 已绕过系统代理…` + `[网络] 轮询作业已绕过系统代理…`;配置 `useSystemProxy:true` 可改回;版本 **1.2.3 → 1.2.5**,分发包 `deploy/yinjia-print-agent.zip` 已重打(13 文件 / 81.8 KB)。**只改代理自己的 HTTP,不动系统代理设置**;现场升级=整包覆盖 `C:\YinjiaPrintAgent\` + 「补启动.bat」按 R。🔴 **PS2 硬要求(客户那台 Win7 自带 PowerShell 2.0)**:改完打印代理**必跑** `tools\printing\check-ps2-compat.ps1`(13 条 PS3+ 写法禁令,本次 PASS 0 FAIL/0 WARN;`make-print-agent-zip.ps1` 打包前也内置这道闸门);本轮还用 compat 的 `Invoke-WebRequestCompat` 做了 A/B(DefaultWebProxy 指死地址必失败、换空 WebProxy 后 HTTP 200)证明**直连在 PS2 路径上同样生效**。⚠ **打印代理是现场独立脚本,换 jar 不会更新** | `docs/development/打印代理-绕过系统代理-20261207.md` |
| 开发与质量踩坑台账(§5.5 前端导出/探针:jsPDF px、html2canvas、`$el` fragment、离屏克隆全宽截图、CJK 键、`char(2)` 尾空格) | `docs/development/开发与质量.md`(**涉 PDF/截图导出/CDP 探针/PS 工具/定长列比较,先读该节**) |
| **制程记录查询:手机拍的正面/反面并进「流程卡 / 配料表」两格**(**2026-12-04** 用户报障原话「这个拍照我手机已经拍了,为什么数据这里看不到」+ 定稿口径「**正面图片就是对应流程卡,反面就是对应配料表,不用额外增加**」):① 先取证 —— 照片一张没丢:测试账套 `ZL-2026-12-0002`(主批次 261204)4 行明细的 `正面照片/反面照片` + `yj_attachment` **8 行**(锚点 `正面照片-<行id>`/`反面照片-<行id>`,16:28:58~16:29:22),正式账套同批次 0 行(手机连的是测试库,与截图一致);② 根因 = `SelfmadeQuery.vue` 只画了 **流程卡/配料表** 两格,手机「自制料制程拍照」写的是另外两格 `正面照片/反面照片`,两套字段互不相干;③ 改法(**先加列、后按用户定稿撤回**):后端 `attachSelfmadeFiles` 的锚点池补 `正面照片-`/`反面照片-`,并把 `流程卡附件` = `流程卡-<id>` ∪ `正面照片-<id>`、`配料表附件` = `配料表-<id>` ∪ `反面照片-<id>`(`mergeSelfmadeFiles` 按附件 id 去重);前端 `SelfmadeQuery.vue` 仍是**两格**(`ATT_COLS` 只有 流程卡/配料表,一段 `v-for` 模板,`MERGE_COLS=[0,5,6,8]`),**不再开「正面照片/反面照片」列**;`en.js` 补 流程卡/配料表 两条译名,守卫 `views/rd/SelfmadeQuery.photos.test.js`;**0 条迁移、不动拍照上传链路与面板字段** | `docs/development/制程记录查询-正面反面照片-20261204.md` |
| **待检验目录在「物料编码」后面加「规格型号」**(**2026-12-08** 用户口径:「待检验目录在物料编码后面加个规格型号」,附现场截图):新列属**物料层**(不进「检验记录目录」分组),纸面列序 = 检测物料类别 / 物料名称 / 物料编码 / **规格型号** / 批次号 / 数量 / 检验状态 / 是否合格 / 检验单号 / 检验数据记录单号;库 `qc_catalog_detail` 加 `规格型号` nvarchar(200) + `yj_field`(detail seq=16 紧跟 物料编码=15、query seq=65)+ 历史回填(**只填空值**);取数优先级 = **检验单明细 `qc_insp_detail.规格型号`(检验员可改的副本)→ 商品档案 `bs_inv.规格型号` 兜底**,两边都空就留空(正式账套 46 行里 19 行的物料四处都没维护);代码 `QcCatalogService.syncFromInspection` 生单/重同步同时写该列,前端 `qcCatalogColumns.js` + `QcCatalogSheet.vue`(含 `K.SPEC`、空行 colspan、`.c-spec` 列宽),导出与纸面同源自动多一列;**未动** `QC_INSP_REC_DETAIL` | `docs/development/待检验目录-物料编码后加规格型号-20261208.md` |
| **来料检验记录 + 不合格品处理单(来料)加「规格型号」**(**2026-12-08** 用户口径:「来料部分新增规格型号,相关的来料检验记录表和对应的不合格品处理单都得加上这个规格」):`qc_insp_rec` / `qc_tc_in` 各加 `规格型号` nvarchar(400) + `yj_field`(header seq=45/55),历史回填(检验记录 ← 检验单明细 规格型号→型号 → 商品档案;处理单 ← 检验数据记录 → 检验单明细),`QcCatalogService` 建记录时写入、`ButtonService.inspRecNgGenerate` 生处理单时带入;纸面:检验报告抬头单独整宽一行、处理单紧跟产品名称一行。另查明待检验目录空白格 = 6 个物料(鑫恒×2 / 依品晟 / 普力迈 / 英克瑞斯×2)在商品档案与采购/暂收/检验四处都没维护规格,不是代码/迁移问题 | `docs/development/来料检验记录与不合格品处理单-加规格型号-20261208.md` |
| **出货检验（功能/表观）纸面红框四项必填**(**2026-12-07** 用户口径:「出货检验（功能）和出货检验（表观）需要能实现红框内的内容必填」,附《出货检验表观》YJ-QR-154 截图):四项 = 明细「检验项目」/ 明细「本批结果判断」/ 表尾「检验结论」/ 表尾「处理意见」,落点按**数据键**分别是 `检验项目` / `结果判断` / `总结论` / `处理方式`(标签≠列名);`tools/migrate-qc-ship-required-20261208.sql` 置 `required=1`(两账套已执行),并把 `处理方式` 的 `place` 去掉 detail(否则前端逐行索要处理意见)+ `hidden=0`(功能单原 hidden=1,`requiredEnforced` 会跳过隐藏字段),三个 alias 补成纸面标签让拦截文案对得上;纸面 `QcProcInspSheet.vue` 加 `isReq()` + 四颗红星,校验仍走 `PanelxList.validateInlineDraft` 与 `ButtonService` 三道闸门;「保存为草稿」照旧豁免必填;护栏 `qcProcInspRequired.test.js`;实测空四项点保存弹「还有 4 项必填未填写」、补齐后保存成功 | `docs/development/出货检验-红框四项必填-20261208.md` |
| **自制料制程拍照:两面改称「流程卡 / 配料表」+ 列表只显示已保存 + 三段可收缩**(**2026-12-08** 用户口径「这里不要叫正反叫流程卡和配料表」/「自制料拍照,单据显示只显示已保存的单据(现在显示的垃圾单据太多了),并且下面可以收缩和扩展」/「已拍照完成(照片数量完整)的在最下方多一行也是可收缩可扩展的」):① **只改称呼不改数据** —— `business/selfmadePhoto.js#FACES` 只改 `label/short`(流程卡/配料表、流/配),**`field` 仍是 `正面照片`/`反面照片`**(附件锚点 `正面照片-<行id>`、后端 `FACE_FRONT/FACE_BACK`、`QueryService.attachSelfmadeFiles` 并列逻辑全不动,改一个字就是存量照片全部失联);② 列表「已保存」判据从 12-07 的「填了材料名就算」收紧成**三条任一**:`yj_doc_status.saved='Y'` / 明细至少一行填了子批次号 / 已拍过照片(拍了一半的活草稿**不许**消失);后端 `SelfmadePhotoService.docs` 带出 `已保存`+`已填子批次行数` 两列并过滤,前端 `isSavedDoc` 是第二道(两处同口径);③ 列表打平成三段 `groupDocs(docs, collapsed, keep)` —— 没录子批次 / 待拍照(带「已完成 a/b 件」)/ **已拍照完成(完成行数 = 行数,默认收起、排最下方、左边条转绿)**,段标题整行点击收缩;纯逻辑带单测 11 条;界面验证 ego + 测试库 5 张探针单(已清) | `tools/archive/_selfmade-photo-saved-list-20261208/README.md` |
| **供应商采购打印·日期过滤 + 合单送货单**(**2026-12-07** 用户口径:「供应商打印:做个过滤,可以只看某个时间段的单据,并且固定下来,现在先固定下来为今年 2026-1-1 到现在。供应商配置那可以统一设置默认配置。每个供应商可以在这个基础上再单独修改,并且保存记忆。」+「采购订单的无金额打印(送货单)也需要有和合单生单一样的功能,也需要考虑赠品数量。(并且可选择单据要考虑上一条的时间过滤、已完成过滤、供应商过滤【供应商过滤是必须的,不能够打开,每个供应商只能看自己的】)」):① 左栏加**日期范围**(默认 `2026-01-01 ~ 今天`,截止空=至今),三层取值 = 供应商账号覆盖 `yj_supplier_account.print_date_from/to` → 全局默认 `yj_app_setting.supplier_portal.print_date_from/to` → 代码兜底;供应商改完自动存自己账号,内部账号只在本次会话生效;后端 `QueryService` 认 `_dateFrom/_dateTo`(只对 `PU_ORDER/SO_ORDER/SUPPLIER_PU_ORDER`);② 「打印 ▼」新增**合单送货单**:选单窗与合单生单共用 `MergePickDocsDialog(mode=delivery)`(日期/已完成/供应商过滤,供应商会话**锁死不打开**),确认后 `MergedDeliveryNoteDialog` 逐行填**本次送货数量 + 赠品数量**,服务端逐单落无金额快照、出一张合并纸(`print-formats.printPuDeliveryNoteMerged`,行带来源订单号、二维码按行出、有赠品才多一列);③ 迁移 `tools/migrate-supplier-print-date-gift-20261207.sql`(两列 + `bl_pu_print.赠品数量` + 两条参数);④ 验证:正式库 2445/1358/113 张三档日期计数、测试库临时供应商账号锁定与合单实跑(已作废清理,账号已删)、ego 截图在 `tools/archive/_supplier-print-20261207/`;**已知**本地正式库 `yj_schema_log` 原有 8 条历史脚本未记账(同日已补齐,见下一行「迁移链补记」)；**2026-12-07 二次/三次修订**:赠品纸面单独占一行(不再占列)/**整单完成才过滤**(行级已完成不显示、也不剔除)/弹窗内可继续「选择单据」/按订单分组、单据头与行首都能叉掉/**0 额度行也列出且不设额度(默认订单数量,可勾选;后端 printInternal 已去掉额度闸,单张/合单有金额/无金额都不限)**(用户报障「勾选后没有对应明细行」的真因)/**选单只显示采购订单数量+已打印数量,合单弹窗去掉已送/剩余可打**(2026-12-07 截图口径)/**双击行填本次备注**(不引用订单行备注,`printInternal` 优先请求备注落快照)(ego 证据 `tools/archive/_delivery-note-rework-20261207/`) | `docs/development/供应商采购打印-日期过滤与合单送货单-20261207.md` |
| **迁移链「未记账」复核 + 出货检验明细表补建**(**2026-12-07** 用户口径:「是代码更新未记账吗?重新记录上去」):逐条核对 8 条未记账脚本的声明对象,发现**不全是记账丢失,而是脚本确实没跑过**(本机两库是较早快照);且 11-23 两条明细表脚本按旧分支引用 `qc_asm_insp_detail.[检验结果]`,当前两库该列 `COL_LENGTH`=NULL ⇒ 重跑必报「列名无效」。处理:① 新增 `tools/migrate-qc-insp-detail-panels-resync-20261207.sql` 按**当前真实列**重建两视图 + 两张 flat 面板/19 字段/授权/译名 + 隐藏 `工单行id`(两账套 12 batches OK);② 直接补跑 close-orphan / sample-reg / menu-sample(空跑 SKIP)/ ship-insp-ng / sign-per-section(25 列+25 字段);③ 有证据的定向 baseline:qc-asm-unlink(无 `合格数量` 字段且无 required `%数量%`)、detail-panels/doclinks(补建后对象全满足)、qc-proc-insp-batch-table(仅测试库,对象已在);④ 两账套 `DbSync sync` = **执行 0 / 跳过 894 / 失败 0**,四单 `FourDocAudit` 两库 `[PASS]`;快照/取证 `tools/archive/_migration-catchup-20261207/`。**不要再 `DbSync run` 旧 11-23 两条脚本**(已被补建取代并 baseline) | `docs/development/迁移链补记与出货检验明细表补建-20261207.md` |
| **生成混料领料报错 = 组装清单把半成品写成成品编码(漏 `**TB`)**(**2026-12-08** 用户报障截图「这一行生成不了混料领料单:组装清单里没有半成品(**TB)…工单 GD-2026-12-0001 第 1 行」,而该产品的 `MIX-2026-12-0004` 明明有 4 行):根因是组装物料清单 `B-34-04_V0002`(来源 组装工艺清单 AP-2026-11-0011)行1 子件编码写成**成品** `B-34-04`,半成品其实是 `B-34-04**TB`(存货档案 所属类别=半成品、单位「支(成型前)」)⇒ 只认 `**TB` 的半成品判定认不出 ⇒ 混料领料找不到半成品;**连带**组装领料会把成品当子件真领料。同类写法另有 AP-2026-10-0006(C-23-11)/ AP-2026-10-0016(A-48-41),金蝶引出的 BOM 都写 `**TB`(以 `**TB` 为准)。修复三条:①迁移 `migrate-asm-bom-semi-code-20261208.sql` 把「子件编码恰好=产品编码 且 存货档案确有 `X**TB`」的组装清单行归一(正式库实测 1 行、测试库 0 行,两账套 `yj_schema_log` 950→951);②`ProcBomArchiveSyncService.normalizeSelfSemiRows` 归档时同口径归一(否则重新归档又写回去),**判据只认「恰好等于 + 存货有 X**TB」,别放宽成裸 TB**;③`MobilePickController.generateOne` 报错拆成「组装清单没有半成品行」与「半成品没混料清单」两种并点名产品。**未动已审核的工艺清单源行** ⇒ 部署前重归档 AP-2026-11-0011 仍会写回,建议界面里把那行改成 `B-34-04**TB` | `docs/development/生成混料领料报错-组装清单半成品写成成品编码-20261208.md` |
| **转ERP 赠品行被金蝶吞行**(**2026-12-09** 用户报障「转erp后为什么赠品没转上去 / 转erp缺少赠品」:MES 采购入库单 `PI-2026-12-0134` 有 2 行(550 有价 + 赠品 3 零价),转ERP 后金蝶 `CGRK-20261209-04019` **只有 1 行 550**,MES 却显示已转ERP)。**两段结论**:①0 价行要带 `ignore_warn=true`(必须补,但**不是真凶**);②**真凶 = 一张单里同时有「挂完整源单的行」和「不挂源单的行」时,金蝶按源单下推重建分录,把不挂源单那条整条丢掉**(与 0 价/is_free/行序都无关,受控实推 A~H 逐项排除);赠品行按 2026-12-04 口径不挂源单 ⇒ 正好踩坑。**解法 = 两段式推送**:先建草稿(只带挂源单的行),再按 `id` `update` 追加不挂源单的行(update 不走下推校验,补进来的赠品行 `src_seq=0`、不占订单已入库);另加推送后按单据 id 回读 `material_entity` 行数核对,少行即 warn + `分录缺失`/`补行失败` 键明示。**教训:凡是"金蝶回成功"的推送,都要回读落地结果再算成功**;另记金蝶**没有开放删除接口**,删单只能用 `POST /jdy/v2/cust/operate {entity_number:'pur_bill_inbound', operate_type:'delete'}`(做实体推送实验前先记住这条) | `docs/development/转ERP赠品行被金蝶吞行-ignore_warn-20261209.md` |
| **采购退货「未审核也回冲已退回」**(**2026-12-09** 用户口径「我们这边也一样，**只要金蝶那边有退货单就返回已退回，不管审核没有，不要影响生单**」)：金蝶对采购退货单是**保存即回冲订单执行量**(订单行 `in_qty` 归 0、`un_out_qty` 回原数量)、**审核才动库存**——实测同单三行对照 `CGRK-20261206-03980`：没退货的两行 `in_qty` 超收(2673/3300)，被退货那行(退货单 `CGTH-20261207-00132` 状态 **Z 未审核**、1204)`in_qty=0 / un_out_qty=1000 / return_qty=1204`，而该物料金蝶现存量仍是 **1204**。改法两处：① `deploy/pur-ret-sync.mjs` 拉取从只 `bill_status='C'` 改为 **C + Z**、`金蝶单据状态` 原样落库；② `BatchService.returnedByOrderLine` 过滤 `IN ('C','Z')`(`ISNULL(...,'C')` 兜底)。**回冲只放大「剩余/可送上限」**(且有 `min(退货,已送)` 夹紧 ⇒ 剩余 ≤ 订单数量)，生单闸门 `assertNotDone` 判的是金蝶是否收满 ⇒ **不影响生单**。连带发现：`[MES:…]` 备注是金蝶**下推时从源入库单复制**的(同样出现在 MES 没推过的 `CGTH-20261203-00129`)，不能当"MES 推的"证据；合单暂收单的批次台账只记**第一张订单**(`yj_doc_batch.source_form_no`)，其它订单视角显示「未登记台账」(合成只读行) | `docs/development/采购退货回填-未审核也回冲-20261209.md` |
| **历史送货单打印**——送货单(无金额/合单)去二维码(**2026-12-14 曾恢复页头二维码、2026-12-15 按「供应商打印的送货单不要二维码」再次撤掉**;单张 + 合单,有金额采购订单不涉及;`deliveryNoteQrText` 已删)、打印弹窗备注改**双击手动填**、批次号作废回收+不许压号、供应商门户新增历史送货单打印页(⭐**2026-12-15 第二轮**:入口改「供应商采购打印」工具栏**按钮跳转**(不占菜单、去掉门户两页签);d_pu_print.合并批次 把合单落下的 N 张 MP 记录串成一批,页面多选「本批 N 张」**一次给整批打材料码**(服务端 printFromDeliveries 整批一个事务、每张单各自只许打一次);送货单明细带 来源打印单号 ⇒ 在「打印材料码」占位记录可见) | docs/development/送货单去二维码-备注手动-批次号回收-历史送货单打印-20261215.md、docs/development/供应商打印送货单去二维码-20261215.md、	ools/archive/_supplier-delivery-note-20261215/、	ools/archive/_supplier-delivery-batch-20261215/ |
| **扫码混料「配料批次号 = 年月日+流水」+ 一锅一混(最大混料重量)**(**2026-12-09** 用户口径:「修改配料批次号为年月日期+编号…物料批次不同就增加尾数编号」/「扫码混料要能把当前的料多次混料,填写最大混料重量…不会被关闭后台清零」;**同日口径修正**:「物料批次完全一样就一直用同一个配料批次号,只变换这个混料记录序号」/「最大数量…不需要写库,只需要在页面内缓存」):① `wo_mixing_list` 加 `配料批次号`(2026120901;**按物料批次组合取号** —— **同一天内**与同工单行上一锅完全一样就沿用同一个号、只把「混料批次/记录序号」+1,换批次或跨天都取新号(号里带日期,跨天沿用会把今天的锅记成昨天;历史 PL 号不沿用;流水超 99 自动加位;同一物料一锅只能一个批次,扫到第二个批次直接拦,先提交本锅再另开新锅);历史单回填原 PL 单号)/`混料重量`/`混料批次`—— 迁移 `tools/migrate-mix-batch-no-20261209.sql`;**最大混料重量不落库**(上午加过的 `plang.混料最大重量` 已被 `migrate-drop-mix-max-weight-20261209.sql` 删除;值只在手机页面内缓存,刷新/换单即丢,随 task/scanMaterial/save 带给服务端现算本批应投);② 本锅应投 = 剩余应投 ×(本锅重量 ÷ 剩余合计,单位折 kg 再加总),最后一锅自然收口;③ 手机明细页加「分锅混料」卡、按钮「提交本锅」,提交后**停在本页**给结果卡(去称重 / **继续下一锅**),已提交单底栏也能继续下一锅;**转速/物料水分填一次接着下一锅沿用**(页面内缓存,换单/退出不保留);④ 电脑端混料记录左列表与纸面「配料批次号」列 = 本锅号 + 第几锅(同号可有多锅)。**注意:草稿行按 (物料,物料批次) 分行,计划用量提交时按实投分摊;drop 脚本必须在换 jar 之后跑(旧 jar 还查那一列)** | `docs/development/扫码混料-配料批次号与分锅混料-20261209.md` |
| **扫码混料「已投 / 剩余应投」按前面各锅的实投计算**(**2026-12-10** 用户口径:「实际投的重量会存在些许偏差值,这个剩余应投合计重量需要实现是按照前面实际投的重量计算,而不是填写的理论当前锅数最大投料重量计算」):`MixScanService.DONE_QTY_SQL` 的已投从 `SUM(计划用量)` 改成 `SUM(实际用量)`(老数据该行为空/0 才退回计划用量)+ 提交后「剩余 / 是否混完」改为按实投重算 ⇒ 现场 `GD-2026-12-0002 #3` 从「已投 100 / 剩余 301.135」变为「已投 110.13 / 剩余 291.005」(整单 401.135);草稿行不算已投、过投料剩余夹 0;本批应投 / 本锅重量跟着剩余走;单据上的 `混料重量`(本锅计划重量)与纸面不变;**0 迁移**;规则级验证 `tools/archive/_mix-actual-remain-20261210/`(PASS 24/24) | `docs/development/扫码混料-剩余按实投计算-20261210.md` |
| **生产工单「补工单」:欠产另建独立工单 + 补产计入原单结案**(**2026-12-09** 用户口径:「产成品入库单和当前工单需求量不对应时,增加补工单(新建工单补充这个量)」):缺口 = 需求 `xq_sl` − 已审核入库 `rk_sl`;补工单 = 新 `GD-` 号 + `是否补工单/补工单来源工单号/补工单来源行id`(plang 三列 + 过滤索引),原单数量/订单占用不动;原单结案 = **入库 + 补产计划量 ≥ 排产**,必须同时改 `PlangClose` / `syncCloseState` / 手工结案 + **DB 触发器 `trg_plang_ja_guard`**(不改触发器会静默改回 N:实测接口 200、留痕有、`ja` 仍 N);门槛 = 有已审核入库单、无未审核入库单、无存活补工单、路线已审核;v1 整笔补不做半补。取证 `tools/archive/_replenish-20261209/` | `docs/development/工单补产-补工单-20261209.md` |
| **送货单(无金额)去掉「交期要求」列**(**2026-12-16** 用户口径:「供应商打印无金额送货单的时候不要交期要求那一行,**有金额那一行保持不变**」):`print-formats` 的 `printPuOrderNoAmount`(单张)/`printPuDeliveryNoteMerged`(合单)行表去掉该列 ⇒ 6 列 / 7 列(补空行、合计行同步减一格);单张打印弹窗 `PurchaseOrderPrintDialog` 该列加 `v-if="showAmount"`(与 单价/小计 同一处理),合单弹窗(`SUPPLIER_PU_ORDER` 与 `PU_ORDER` 共用前者)整列删除并去掉行上的 `预计到货日期`;**有金额(银嘉采购订单)一字不动**,注意事项第 1 条(含「交期要求」四个字)是两版共用固定条款也不动 ⇒ 验收看**表头**别用全文搜索;数据侧 `bl_pu_print.[交期要求]` 照落(有金额/记录明细/重打都吃这份快照)。**0 迁移 / 0 新词条** | `docs/development/送货单去掉交期要求列-20261216.md`、`tools/archive/_delivery-duedate-20261216/` |
| **自制料「标识卡」:二维码配卡面 = 物料编码/物料批次/物料重量 + 二维码在旁**(**2026-12-10** 用户口径:「当前自制物料的二维码得一个标识卡,实现物料编码:,物料批次:,物料重量:,还有二维码在旁边」):卡面三行 = 材料名 / 主批次 / **总数量**(子批次数量之和,与二维码第三段同一个数);二维码内容仍是 `材料名#主批次#总数量`(2026-12-09 口径不动,`business/selfmadeQty.js#selfmadeQrText` 唯一真源);新增 `business/selfmadeLabel.js`(**75×100mm 竖版**卡面:三行在上、二维码右下;卡高比纸高少 0.4mm 防亚像素空页,换纸只改 `LABEL_SIZE` 一行)+ `business/selfmadeLabelPrint.js`(两页共用出纸,走 `printInPage`,删掉两处 `window.open` 裸二维码);录入页二维码格改卡面预览(列宽 150→260)、查询页弹窗改卡面 +「打印标识卡」;**零迁移**;⪢ 版面坑:预览行曾用 `align-items:flex-end`,材料名折行会把「物料编码:」标签顶到第二行下面 ⇒ 改 `flex-start`(DOM 实测三行 `kTop === vTop`);护栏 `business/selfmadeLabel.test.js`、`core/views/selfmade.test.js` | `docs/development/自制料标识卡-20261210.md`、`tools/archive/_selfmade-label-20261210/` |
| **供应商打印送货单/材料码最高超额比例(默认 20%,供应商权限配置可设)**(**2026-12-15** 用户口径:「供应商采购订单打印送货单和材料码(在供应商权限配置里面设置)只能超额打20%」+ 同日第二轮「内部账号也做限制」):全局默认 `yj_app_setting.supplier_portal.print_over_ratio=0.2` + 每家账号 `yj_supplier_account.print_over_ratio` 可覆盖(迁移 `tools/migrate-supplier-print-over-ratio-20261215.sql`);**所有账号**的送货单(无金额,单张/合单/互打)与材料码(弹窗/打印/历史送货单)按该比例封顶(供应商账号可账号覆盖,内部账号=全局默认;有金额采购订单仍不设额度);顺手修真 bug:材料码撞号闸查 `bd_pu_order`(无批次号列)改为 `bd_pu_label`;探针 `OverRatioProbe` 24/24 PASS;ego 截图见 archive | `docs/development/供应商打印最高超额比例-20261215.md`、`tools/archive/_supplier-print-over-ratio-20261215/` |
| **供应商打印不允许超送**(**2026-12-22** 用户口径:「供应商打印不能设置超送,必须等于订单数量,赠品保留」):撤销 2026-12-15 的最高超额比例设置(供应商权限配置页删输入/列/编辑项,后端取比例固定 0,`/defaults` 忽略 `overRatio`);送货单(无金额,单张/合单/互打)+ 材料码(弹窗/打印/历史送货单)上限恢复=订单数量(已送/已退回/已打印滚动扣减,按单位精度取整;有金额版式仍不设额度);**赠品数量保留**(不占订单数量上限);清理迁移 `tools/migrate-supplier-print-no-over-ratio-20261222.sql`(全局参数归 0、账号覆盖清 NULL);护栏 `supplierPrintOverRatio.test.js` 已改为新口径 | `docs/development/供应商打印不允许超送-20261222.md` |
| **供应商打印材料码按送货单 + 送货单重打可补多份**(**2026-12-22** 用户口径:「供应商打印材料码必须根据送货单来打印（现在没有显示已经打印的送货单）。还有图三可以补打印几张」):供应商面板「打印材料码」来源只列已打印**送货单(无金额)**并自动带入最近未打码那张;数量严格取送货单行且锁定,未选送货单不许打印;确认走 `/supplier/portal/deliveryNote/labels`(`PuLabelService.printFromDeliveries`,不再按订单剩余可打二次卡);内部采购订单原口径不变;送货单与材料码「重打」都先问份数 1~50,后端 `print_count` 按份数累加;送货单纸面一次出多份,材料码按每箱数量摊卡(**尾箱单独一张**)后重复份数;每箱数量仍必填;**同日补修**:历史送货单打印弹窗「作废」误传 `{单据编号}` 键(后端 `/px/puLabel/void` 只认 `docNo`)⇒ 供应商在历史送货单入口作废材料码报「缺少打印单号」,改为 `{ docNo }`(管理员在采购订单弹窗走 `engine.puLabelVoid` 不受影响) | `docs/development/供应商打印材料码按送货单与重打份数-20261222.md`、`tools/archive/_supplier-label-by-delivery-20261222/` |
| **打印送货单/材料码受「生单占用量」限制 + 已完成明细只可查看**(**2026-12-22** 用户口径「供应商打印送货单（材料码也一样，和打印送货单对齐）也要被生单占用量限制，已完成明细也不能够打印，但可以打开查看。加个占用量和已完成状态的显示」):`OrderLinePending.isDone` 统一判定 `已完成 = 金蝶未入库 − 在途占用 ≤ 0`(与生单/选单同源);送货单(无金额)/材料码(弹窗+登记)/历史送货单打码额度改为 `min(订单数量 − 已送 + 已退回, 金蝶未入库 − 在途占用) − 本通道已占用`,已完成归 0 并在服务端拒绝(提示可查看);前端单张/合单送货单、材料码、历史送货单清单/弹窗、送货单选单窗新增**占用数量 / 状态**列,已完成行禁选但仍显示可查看;有金额采购订单打印仍不设额度;材料码「已生单补打」仍放行;0 迁移;历史送货单打码重新校验可用量/已完成(覆盖同日上午「不再二次卡」) | `docs/development/打印送货单与材料码受生单占用限制-20261222.md` |
| **历史送货单页面「补打送货单」**(**2026-12-26** 用户口径「历史打印送货单界面打印给一个按钮，就是可以补打送货单」):`SupplierDeliveryNotePrint.vue` 底部打印条加「补打送货单」按钮;选中单张/合并送货单(同合并批次 N 张 MP)后问份数 1~50,`POST /api/supplier/portal/deliveryNote/reprint` → `PuPrintService.reprintDeliveryNote` 按落库快照原样重打(合并纸一行一个来源订单号),只累加 `打印次数`,不新增记录/不改数量;内部要 `SUPPLIER_PU_ORDER` 查看权,供应商逐单核归属且多张须同供应商+同合并批次;0 迁移;护栏 `supplierDeliveryNoteReprint.test.js` | `docs/development/历史送货单-补打送货单-20261226.md` |
| **待检验目录（自制）单号已审核变蓝**(**2026-12-26** 用户口径「对应的单据已审核后改成蓝色，未审核正常」，红圈「检验数据记录单号 / 来源单号」):视图 `v_qc_self_catalog` 补 `检验数据记录已审核`(ZZJY 的 `单据状态=已审核`)与 `来源单已审核`(IJ- 查 `QC_INSP` 的 `yj_doc_status.shr`,无状态行回退 `qc_insp.审核时间/单据状态`;旧制程查 `RD_SELFMADE`),两 `yj_field` 隐藏字段+en/ja 译名;`QcSelfCatalogSheet.vue` 两列单号文本按标记加 `.cs-no-audited`(**#1f5fa8 加粗**),未审核保持默认色;迁移 `tools/migrate-self-catalog-audit-color-20261226.sql`(本机两账套已跑,先补 `migrate-self-purchase-inspection-20261224.sql`);护栏 `qcSelfCatalogAuditColor.test.js` | `docs/development/待检验目录自制-单号已审核变蓝-20261226.md` |
| 通用设计资产库(供其它项目参考) | `https://github.com/MyPanda-Hash/CHENGXIAO` |
