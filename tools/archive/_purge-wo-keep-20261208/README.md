# 生产工单清理：只保留 2026-12-08，其余全部作废（2026-12-08）

## 0. 用户口径

> 「这个 `db\HSDZ_MES_manual_20261208-131712.bak` 服务器中除了 12.08 这个日期的生产工单，其他都删除掉。」

确认后选定范围：

- **范围 C = 全部一起作废**：工单行 + 生产台账（排产/报工/工序进度/预排/日排产/工单BOM/混料/流转卡/半成品/扫码领料）
  + 首件/出货(功能)/出货(表观)检验 + 产成品入库 + 生产领料/退料；
- **两账套都做**：`HSDZ_MES`（正式）+ `HSDZ_MES_TEST`（测试）。

目标服务器：`36.140.66.163:1433`（账号 `yinjia`），应用 `http://36.140.66.163:8090`。

## 1. 为什么是「作废」而不是物理 DELETE

`plang` 是外部单据表（手机端小程序/参考库**直连同一个库**写），全库口径一直是 `asp_cancel='Y'` 软删；
生产工单列表、待排产池、排产、报工、追溯、看板都带 `ISNULL(asp_cancel,'N')<>'Y'` 过滤 ⇒ 作废后效果等同删除，
但**可回滚**、不会留下孤儿外键。与先例 `tools/migrate-purge-unclosed-wo-20261019.sql` 同一手法。

留痕标记：`asp_user2 = N'清理12-08以前工单-20261208'`（`yj_doc_status` 打在 `cancel_by`）。
⚠ 覆盖 `asp_user2`（最后修改人）是刻意的，审核人仍在 `yj_doc_status.shr`。

## 2. 执行结果

### 正式库 HSDZ_MES

| 项 | 行数 |
|---|---:|
| 清理前在册工单行 | 466 |
| 保留（工单日期 = 2026-12-08） | **2**：`GD-2026-12-0001`(行1)、`GD-2026-12-0002`(行3) |
| 作废工单行 | 464（其中 385 行原本已结案/已入库，79 行未结案） |

逐表作废（`_scratch` 日志见 `apply-prod-20261208.log`）：

| 表 | 行数 | 表 | 行数 |
|---|---:|---|---:|
| `scjl` 报工 | 1,221 | `qc_first_insp_detail` | 35,550 |
| `wo_progress` 工序进度 | 1,152 | `qc_first_insp_head` | 395 |
| `wo_process_line` 预排 | 284 | `qc_proc_insp_detail` | 2,323 |
| `wo_day_plan` 日排产 | 18 | `qc_proc_insp_head` | 404 |
| `wo_bom` 临时用料 | 6 | `qc_asm_insp_detail` | 1,014 |
| `wo_mixing_list` 混料记录 | 2 | `qc_asm_insp_head` | 395 |
| `wo_proc_card_head` 流转卡 | 1 | `bl_finish_in` / `bd_finish_in` | 427 / 420 |
| `wo_semi_print` 半成品 | 1 | `bl_material_out` / `bd_material_out` | 1,153 / 386 |
| `wo_pick_doc` 扫码领料 | 26 | `bl_material_ret` / `bd_material_ret` | 1 / 1 |
| `wo_pick_return` | 1 | `plang_pc` 排产 | 431 |
| | | `plang` 工单行 | 464 |

- `yj_doc_status`：首件 388 / 功能 393 / 表观 386 / 入库 419 / 领料 385 / 退料 1 张置 `canceled='Y'`；
- `form_flow_link`：撤销 462 条 `ACTIVE` 的 SO→PLANG 占用链（订单行回到「订单结转」可重转）；
- 合计作废 **46,076 行**；脚本自检 `[PASS]`：已无 2026-12-08 以前的工单行。

### 测试库 HSDZ_MES_TEST

- 清理前在册 466 行，保留 1 行（`GD-2026-12-0004`，12-08 13:33 建），作废 **46,131 行**（含 `qc_bhc` 2 张、
  `wo_semi_pick` 2 行、`wo_mixing_list` 12 行等测试库特有的演示数据）；自检 `[PASS]`。

## 3. 验收证据

1. **SQL**（正式库）：

   ```text
   plang 在册 = 2（GD-2026-12-0002 / GD-2026-12-0001，均在 2026-12-08）
   plang 带清理标记 = 464
   scjl 在册 = 2、wo_progress 在册 = 0
   ```

2. **界面**（正式服务器 8090，ego 浏览器实拍，见 `round-01-workorder-list.png`）：

   ```text
   #/prod/plan/workOrderList  →  共有数据: 2 条
   GD-2026-12-0002 2026-12-08 … 未完工
   GD-2026-12-0001 2026-12-08 … 未完工
   ```

## 4. 没有动的东西（刻意的）

- **库存数量**：`kucun` 以金蝶为准（每 5 分钟覆盖）；`v_stock_balance` 的流水只来自 `inh`/`outh`（历史补写），
  作废入库/领料**单据**不会改库存余额；
- **号池 `s_allno`**：编号只增不删（删号 = 重发号，项目铁律），`GD-2026-…` 记录原样；
- **已转 ERP 的标记**：MES 侧作废单据不会回撤金蝶里已生成的单据（金蝶仍是账务真源）；
- 研发区（`RD_*`）、采购链、销售等其它模块一行未动。

## 5. 回滚

```powershell
cd tools
# 先看行数（只读）
java -cp lib\mssql-jdbc.jar archive\_purge-wo-keep-20261208\RunScript.java `
  "jdbc:sqlserver://36.140.66.163:1433;databaseName=HSDZ_MES;encrypt=false" yinjia <口令> `
  archive\_purge-wo-keep-20261208\rollback-wo-keep-20261208.sql
# 确认后把脚本里 @apply 改成 1 再跑（两账套各一次）
```

- 回滚按标记反查，不碰其它作废数据；
- 已知边界：`asp_user2` 只能清空、不能还原成原操作人；`form_flow_link` 无时间戳，会把本次之前就已撤销的
  1 条占用链一起激活（实测仅 1 条）。
- 整库兜底：清理前 13:17 的手工备份 `db\HSDZ_MES_manual_20261208-131712.bak`（348 MB）；
  部署台账 #121 记的服务器备份 `C:\yinjia\backup\pre-deploy-20261208-131057.bak`。

## 6. 复跑

```powershell
cd tools
# DRY-RUN（默认 @apply=0，只报行数）
java -cp lib\mssql-jdbc.jar archive\_purge-wo-keep-20261208\RunScript.java `
  "jdbc:sqlserver://36.140.66.163:1433;databaseName=HSDZ_MES;encrypt=false" yinjia <口令> `
  archive\_purge-wo-keep-20261208\purge-wo-keep-20261208.sql
```

> `RunScript.java` 是本目录自带的一次性执行器（`tools/SqlRunner.java` 在同一批多语句时只打印第一个结果集，
> 这里需要逐表报告，故单独放一个）。脚本幂等：已作废的行不会再被统计/修改。

## 7. 注意

- 外部系统（手机端小程序/参考库）仍会直写 `plang`：如果那边还有旧单被重新推送/编辑，可能再次出现在列表，
  需要外部系统侧同步清掉；
- 清理口径是「工单日期 = 2026-12-08」，不是「转单时间」；`pl_date` 带时分秒，脚本按 `CONVERT(varchar(10), …)` 取日。

## 8. 测试库已回滚（2026-12-08 13:47）

用户口径：「把测试库的数据回滚一下」——正式库保持「只留 12-08 两单」，测试库恢复成清理前的样子。

- 执行 `rollback-wo-keep-20261208.sql`（`@apply=1`，库 `HSDZ_MES_TEST`），日志 `rollback-test-20261208.log`；
- 恢复 46,131 行：`plang` 465 行、报工 1,201、工序进度 1,152、预排 219、混料记录 12、流转卡/半成品/领料等，
  检验明细 39,000 行、入库 421 张、领料 387 张、退料 4 张；
- `yj_doc_status` 恢复 1,982 张，`form_flow_link` 恢复 464 条占用链；
- 复核：测试库在册工单 **466 行**（= 清理前）、清理标记行 **0**、`GD-2026-12-0004` 等 12-08 行原样在册；
- 修复：回滚脚本原来在循环末尾才恢复占用链，而那时 `plang.asp_user2` 已被清空 ⇒ 先抓 `#plnos` 快照再恢复
  （正式库若也要回滚，现在同样可用）。
