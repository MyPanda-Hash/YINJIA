# `_mix-moisture-20261211` — 「物料水分」从提交挪到称重提交(2026-12-11)

用户口径:**「这个水分是混完料才能填的,需要修改一下填写位置。」** + 追问确认 **「水分应该是必填了」**。
落点 = 「半成品称重 · 打标」页(`MobileSemiPrintDoc.vue`)的**称重提交**;口径与代码改动见
`docs/development/扫码混料-物料水分改到称重提交-20261211.md`。

## 目录

| 文件 | 是什么 |
|---|---|
| `_Q.java` | 两账套取证:① `wo_mixing_list.物料水分` 列在不在(COL_LENGTH=60 字节 = nvarchar(30));② 已提交单的水分分布;③ 挑 e2e 用的单 |
| `probe-db.txt` | 上面那支的输出(改前快照) |
| `_Cleanup.java` / `cleanup.txt` | e2e 造的数据**清理 + 复核**:删件 1 行、水分置回 NULL 6 行、正式库 PL2610210002 仍 0 件/NULL |
| `_Q2.java` / `_Q3.java` | 找「能打开混料明细页」的工单行(结果:测试库快照里没有,正式库有 3 条) |
| `ego/round-*.mjs` | ego 浏览器可复跑脚本(第 1~8 轮) |
| `ego/round-*.png` | 每一轮的截图 |
| `frontend-test.log` / `frontend-test-after.log` | 前端全量单测(改后;见下面"单测") |

## e2e 结论(全部在**测试账套 YJ_TEST / HSDZ_MES_TEST**,正式库只读)

| 轮次 | 验的什么 | 结果 |
|---|---|---|
| round-04 | 「提交本锅」工艺参数卡 | **只剩 3 个输入**:开始时间 / 结束时间 / 转速;页面里 `input[placeholder*="8.5"]` = **0 个**;hint 文案已改成「…物料水分在「称重提交」时填(混完料才测)」 |
| round-05 | 「半成品称重 · 打标」页 | 新增 `* 物料水分`(占位符「如 8.5%（必填）」)+ 黄色必填提示;`称重提交` **disabled=true**;不带水分的 `POST /api/px/semi/print/weigh` → **400** `请先填写物料水分:混完料才能测,这一格必填(纸面《成型配料记录》要印它)`,**不落任何行** |
| round-06 | 带水分称重提交 | `POST …/weigh {重量:1.5, 物料水分:'8.5%'}` → 200,回包含 `物料水分:"8.5%"`;重开页面水分**回填且只读**(已称过);件出现(未打印);`GET /api/px/mix/doc` 的 `物料水分 = 8.5%` |
| round-08 | 电脑端「混料记录」纸面 | 《成型配料记录》表头仍是 17 列,**「物料水分」那格印出 `8.5%`** —— 纸面/代理零改动,因为读的是同一列 |

⚠ round-04 截图顶部有一条「没有找到工单行 GD-2026-10-0089 #3」:测试库是正式库的旧快照,那条
`plang` 行在快照里不存在(混料单 `PL2610210002` 却存在)。**工艺参数卡照常渲染**,3 格、无水分输入,
不影响本次要验的点;正式库有可用的工单行(`GD-2026-10-0229#1` 等,见 `_Q3.java`),但那是真实业务账套,
没有为截图去动它。

## 单测

- 本任务相关 4 个文件:`node --test src/business/mixScan.test.js src/business/semiWeigh.test.js src/views/mobile/mobileMixScaleOnly.test.js` ⇒ **67/67 通过**。
- 全量 `npm test`(后一次):**3036 条 / 通过 3025 / 失败 11**。11 条**全部与本任务无关**且改前即红
  (它们读的源文件本次一行未动):
  1. `generateLinesDialog.test.js` — `en.js` 缺 `选择送货单 / 已从送货单带入`(他人未完成功能的词条);
  2. `railStatusTabs.test.js` ×2 — 现役 `RAIL_STATUS_TABS` 是 `RD_PROD_INFO/RD_APPROVAL`(与期望的三张工序检验单不一致);
  3. `recordSheetConfigs.livedb.test.js` ×5 — 本机没有 `SQLCMD.EXE`,`spawnSync ENOENT`(环境问题);
  4. `sampleGridInfo.test.js` ×3 — 样品单客户格/日期格渲染数与期望不符(他人改动)。
  `frontend-test.log` 是**改前**那一跑(含本任务那条旧的 `:disabled="!(liveQty > 0)"` 守卫,12 条失败),
  `frontend-test-after.log` 是**改后**(11 条,本任务那条已随口径更新通过)。

## 复跑

```powershell
# 1) 起 8090(本机正式库实例;e2e 用登录工厂 YJ_TEST 的会话,写的是测试账套)
powershell -ExecutionPolicy Bypass -File tools\scripts\start-prod.ps1
# 2) 跑某一轮(脚本自己登录 YJ_TEST 并把会话写进 localStorage)
ego-browser nodejs -e "await import('file:///C:/Users/vigna/ego/mix-moisture-weigh-20261211/round-05.mjs')"
# 3) 清理(只用测试账套;正式库只核对)
cd tools\archive\_mix-moisture-20261211
& "$env:JAVA_HOME\bin\java.exe" -cp ..\..\lib\mssql-jdbc.jar _Cleanup.java
```

`ego/round-06.mjs` 会**真的写一条件+水分**到测试账套 `PL2610210002`,跑完必须执行 `_Cleanup.java`
(输出应是「删除 1 行 / 水分置回 NULL 6 行 / 正式库 0 件 NULL」)。
