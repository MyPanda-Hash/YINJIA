# 研发数据记录表「保存丢值」同类问题排查（2026-12-22）

起因：客户反馈功能性滤效「4.数据结论」保存不上（已由
`tools/migrate-rd-filter-eff-conclusion-20261222.sql` 修复）。按要求检查**其余研发单据**是否存在
同一类问题：纸面/配置里绑定的数据键没有 `yj_field` 登记（或 `place` 不对），导致
`ButtonService.labelsToCols` 静默丢弃、`QueryService.selectCols` 读不回。

## 审计范围（26 个 RD_* 面板 / 632 个纸面数据键）

- `recordSheetConfigs.js` 全部 20 个面板：config 的 `dataTables` / `sections` / `variants` /
  `cover` / `info` / `conclusion` / `remark` 等所有 `key`（排除只读派生：`tailTables` 固定附录、
  `ledger` 汇总列、`prodPick`/`autoFill` 跨面板映射源）；
- `docSheetConfigs.js` 5 个面板：`RD_APPROVAL` / `RD_PLAN` / `RD_SAMPLE_EXT` / `RD_SAMPLE_ND` /
  `RD_SAMPLE_INT` 的全部 `key`（`grid.cols` 为 detail 行字段）；
- `DataRecordSheet.vue`（`RD_FILTER_EFF`）模板里硬编码的 `head[...]` / `row[...]` /
  `dtHidden/dtLabel` / 动态 `${n}` 样品列（1..6）；
- `recordBasics.js` 8 张数据记录表的「1.基本信息」行（`样品配方N` / `样品信息N` 展开到 6）。

对每个键在活库 `yj_field` 中按 **label 存在** + **place 含 header/detail** 双重校验。

## 结论

**生产账套 `HSDZ_MES`：0 个问题。** 其余 7 张数据记录表 + 实验室 4 张 + 立项/计划/样品/规格书/
工艺清单/检验计划等 RD 纸面键全部有 `yj_field` 登记且 `place` 正确。

**测试账套 `HSDZ_MES_TEST`：88 个键缺失**，集中在 8 张数据记录表的「1.基本信息」
（`样品配方2..6` / `样品信息2..6` / `测试要求` / `测试标准` / `测试时间` 等）、`RD_APPROVAL.项目名称`、
`RD_SELF...` 等。原因**不是代码缺陷**，而是测试库是旧快照：`DbSync status` 显示
`HSDZ_MES_TEST` 有 **42 条迁移未执行**（`新增 42 / 一致 916 / 变更 4`），其中包括
`migrate-rd-record-basics-20261216.sql`、`migrate-approval-project-name-20261212.sql`、
`migrate-rd-sheet-order-20261216.sql`、`migrate-selfmade-qty-20261209.sql`、
`migrate-spike-water-group-owner-20261216.sql` 等；相应物理列在测试库里也不存在。
本次未动测试库结构（属于环境陈旧，按 `AGENTS.md §2.3` 走正式迁移/重建，不在本次修复范围）。

## 复跑

```powershell
cd tools
$env:YINJIA_SQL_PASS = 'Yinjia@2026'
foreach ($db in 'HSDZ_MES','HSDZ_MES_TEST') {
  $url = "jdbc:sqlserver://127.0.0.1:1433;databaseName=$db;encrypt=false;trustServerCertificate=true"
  java "-Dstdout.encoding=UTF-8" -cp lib/mssql-jdbc.jar verify/FieldMetaDump.java $url yinjia 'Yinjia@2026' |
    Out-File -Encoding utf8 "$env:TEMP\rd_fields_$db.tsv"
}
cd ..
node tools/archive/_rd-save-audit-20261222/audit.mjs "$env:TEMP\rd_fields_HSDZ_MES.tsv" "$env:TEMP\rd_fields_HSDZ_MES_TEST.tsv"
# 两库字段差异明细（测试库缺哪些）：
node tools/archive/_rd-save-audit-20261222/compare.mjs "$env:TEMP\rd_fields_HSDZ_MES.tsv" "$env:TEMP\rd_fields_HSDZ_MES_TEST.tsv"
```

当前输出：`PROD problems: 0`；`TEST: 面板 26 / 键 632 / 问题 88`。
