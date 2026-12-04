# 取证目录:待检验目录「是否合格」= 标准库 + 完成检验必填(2026-12-02)

用户口径:「合不合格用标准库来维护。可以增加，并且是必填才能完成。」

实现说明见 `docs/development/待检验目录-是否合格标准库与必填-20261202.md`。

## 一、SQL 探针(`java -cp lib\mssql-jdbc.jar SqlRunner.java <url> yinjia <pass> <file>`)

| 文件 | 作用 |
|---|---|
| `q-01-field.sql` | 改前/改后对照:`yj_field` 两行(是否合格)的 data_type/dict_sql + `qc.*` 各标准库条目数 |
| `q-02-test-db.sql` | 测试账套待检验行(107 行)与面板按钮(batch 3 报 `yj_button` 不存在属预期:按钮在 `yj_panel.config`) |
| `q-03-prod-rows.sql` | 正式库待检验行(43 行)+ `yj_schema_log` 形状 |
| `q-04-final.sql` | **收尾取证**:两账套元数据 / 库条目 / 探针残留=0 / 被 409 拒的行未被改动 |

## 二、ego 取证(`ego-browser nodejs -e "await import('file:///<round-NN.mjs>')"`)

| 轮次 | 断言 | 结论 |
|---|---|---|
| `round-03.mjs` | 登录 → 待检验目录 43 行 → 打开「完成检验」弹窗 | 红星、必填提示、⧉ 标准库维护 都在 |
| `round-05.mjs` | 用真实鼠标点开 `.el-select__wrapper` | 下拉 = 标准库两条 `合格 / 不合格` |
| `round-06.mjs` | 不选就点确定 | 提示「请先选择「是否合格」再完成检验（必填）」、弹窗不关、43 行不变 |
| `round-07.mjs` | 「⧉ 标准库维护」+ 界面新增一条 | 提示「已加入标准库」,表格多一行 |
| `round-06.mjs` | 新增后重开弹窗看下拉 | 新条目即时出现在候选里(证明「可以增加」) |
| `round-08.mjs` | 直调 `/api/px/callButton` 空判定 | HTTP 409 + 本任务的提示语 |
| `round-09.mjs` | 面板配置字段规格 | `dataType=标准库 / stdLib=qc.catalog_result / options=[合格,不合格]` |

截图:`r03-01-catalog.png`、`r03-02-dialog.png`、`r05-01-dropdown.png`、`r06-01-required-warning.png`、
`r06-03-options-after-add.png`、`r07-01-stdlib-dialog.png`、`r07-02-after-ui-add.png`。

## 三、造数清理

两轮取证各新增了一条探针条目(`让步接收（探针·待删）` id=296 / `让步接收（界面探针·待删）` id=297),
均用 `/api/stdlib/destroy` **真删**;`q-04-final.sql` 复核:两账套 `content LIKE '%探针%'` = **0 行**,
库回到「合格 / 不合格」两条,**没有完成任何一张真实检验**(被拦的那次 409 前后行状态一致)。
