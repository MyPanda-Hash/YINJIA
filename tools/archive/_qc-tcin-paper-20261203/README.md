# 不合格品处理单(来料) 纸面收紧 —— 取证与复跑（2026-12-03）

对应文档：`docs/development/来料不合格分支改道-不合格品处理单-20261128.md` §十二
迁移脚本：`tools/migrate-qc-tcin-paper-slim-20261203.sql`

## 一、这一轮改了什么（对应用户 6 张截图）

> 📷 截图**不入库**（`.gitignore` 有 `*.png`）：下表里的 `ego/round-NN-*.png` 指
> `C:/Users/Lenovo/ego/qc-tcin-paper-20261203/` 下的同名文件；复跑 `ego/round-NN.mjs` 会重新落一份。
> 入库的是**生成它们的脚本**（每轮一个 `round-NN.mjs`，不覆盖），脚本里写死了截图落盘路径。

| 图 | 口径 | 取证 |
|---|---|---|
| 一 | 不合格品比例 = 不合格品数量 ÷ 总数量，自动算（不再手打） | `ego/round-10-draft.png`（2000kg/500 → 25%，改成 1000kg → 50%，落库 50%） |
| 二 | 申请人可以手动填（新头字段 `qc_tc_in.申请人`），**且不预填**（2026-12-03 二修） | `ego/round-19-applicant-empty.png`（新建时输入框为空）、`ego/round-21-applicant-filled.png`（手填「测试申请人乙」）、`ego/round-16b-after-submit.png`（申请人：测试申请人甲） |
| 三 | 检验数据记录链接挂到「不良说明」格 | `ego/round-04-sheet-test-db.png`（⧉ 检验数据记录 JYSJ-2026-11-0021 在不良说明格里） |
| 四/五 | 删除「销售部意见」「产品开发部意见」两整块 | `ego/round-04-sheet-test-db.png`、`ego/round-17-lower.png`（只剩品质部意见 / 研发意见） |
| 六 | 提交审核时「编制」带入手填的申请人 | `ego/round-17-lower.png`（编制：测试申请人甲）、库证见下 |

## 二、库证（测试账套 HSDZ_MES_TEST，造数单已清理）

```
提交前：申请人=测试申请人甲  编制人=NULL     不合格品比例=50%   pending=N
提交后：申请人=测试申请人甲  编制人=测试申请人甲  不合格品比例=50%   pending=Y(pending_by=admin)
清理后：qc_tc_in / yj_doc_status / yj_form_approval 三张各 0 行（造数单 TCI-2026-12-0001）

二修（申请人改为不预填）的库证：
TCI-2026-12-0002  申请人=null       编制人=系统管理员     ← 申请人留空提交，落"提交人"兜底
TCI-2026-12-0003  申请人=测试申请人乙  编制人=测试申请人乙   ← 手填申请人，编制跟着带过去
两张造数单验证后同样三张各 0 行。
```

## 二·补、打包产物（本地 8090 的 jar）

改完前端后要把 `frontend/dist` 同步进 `backend/src/main/resources/static`（仓库跟踪它），
并让本地 8090 的 jar 也带上：**停 8090 → `jar uf target\yinjia-mes-backend-0.1.0.jar -C <stage> BOOT-INF` → 起**
（只覆盖静态产物，不动 `BOOT-INF/classes` 里的后端 class；不要走 `start-prod.ps1` 起，它会先跑 `sync-db.bat`）。

判据（别只看"我改了源码"）：`http://127.0.0.1:8090/assets/PanelxList-<hash>.js` 能取到仓库现役那个 hash，
且旧包里有 `[["申请人",(…)=>…userName`、新包里 **0 处**（本次实测：旧包 1 处 → 新包 0 处）。

## 三、复跑方式

前置：`tools/scripts/start-prod.ps1`（8090，本机两账套路由登录工厂选）+ `frontend/start-vite.bat`（5173）。

```powershell
# 1) 迁移（两账套；脚本幂等）
cd D:\YINJIA-main\_scratch\qc-tcin-20261203
java -cp ..\..\tools\lib\mssql-jdbc.jar ..\..\tools\SqlRunner.java `
  "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES;encrypt=false" yinjia "Yinjia@2026" `
  ..\..\tools\migrate-qc-tcin-paper-slim-20261203.sql

# 2) 界面（ego 浏览器；登录工厂选「YINJIA-MES·测试库」= YJ_TEST）
ego-browser nodejs -e "await import('file:///D:/YINJIA-main/tools/archive/_qc-tcin-paper-20261203/ego/round-10.mjs')"
ego-browser nodejs -e "await import('file:///D:/YINJIA-main/tools/archive/_qc-tcin-paper-20261203/ego/round-16.mjs')"
ego-browser nodejs -e "await import('file:///D:/YINJIA-main/tools/archive/_qc-tcin-paper-20261203/ego/round-17.mjs')"
```

> ⚠ 这些脚本是**当时那一轮**的原始脚本（`round-NN.mjs` 一轮一个新文件、不覆盖）：
> `round-02/04` 看只读纸面，`round-09/10` 建草稿并填数，`round-16` 提交审批，`round-17` 看下半页；
> `round-19` 验「新建时申请人空着 + 留空提交落提交人」、`round-20/21` 建第二张并手填申请人后提交。
> `round-05/06/08/11/13/14/15/18` 是**定位/建单过程中的轮次**（右栏按钮是 `div.as-side-btn` 不是 `<button>`、
> 列表行不是 `.el-table__row`、`?docNo=` 在后台重启期会 500、点「新增」后视图仍停在被 pin 的旧单
> —— 新单号要去库里查）—— 保留下来是为了下次别再踩同样的坑。

## 四、一次性探针

`Q.java` + `q*.sql` = 当轮查库探针（`java -cp lib/mssql-jdbc.jar Q.java <库名> <sql文件>`，
按 TSV 打印结果集）。用途：核 `yj_field` 行、`qc_tc_in` 列、造数前后计数。
