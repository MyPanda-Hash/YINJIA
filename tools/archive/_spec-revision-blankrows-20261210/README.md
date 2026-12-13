# 规格书「修订记录」只读态 18 行 — ego 取证（2026-12-10）

## 用户口径

> 「这个修订记录默认增加 18 列（行）」

规格书 `RD_SPEC_DOC` 的修订记录表配置里**本来就有** `blankRows: 18 + fixedRows: true`
（`recordSheetConfigs.js`，与组装/成型/出货检验计划三个面板一致），但那条预铺只对
`editable`（草稿/修改中）生效。单据一经提交/归档整页转只读，表格就只剩一行「—」，
A4 打印出的不是 18 行空表 —— 本轮补的就是这块。

## 改法

`RecordSheetPanels.vue` 新增 `blankFillerRows(dt)` / `blankFillerCell(dt, bi, c)`：

- 只在**只读**态、且 `dt.blankRows > 0`、且本表区行数不足时补；
- 补出来的是**显示行**（不写 `head.detail`、不进保存），序号口径与可编辑态预铺一致
  （只有 `autoSeqBar` 表才编序号）；
- 可编辑态继续由原 `blankRows` watch 真铺行并落库（两条路不能同时补，否则 36 行）；
- 空表「—」占位改成「既没行、也没补空行」时才出。

## 复跑

```powershell
ego-browser nodejs -e "await import('file:///C:/Users/vigna/ego/spec-revision-blankrows-20261210/round-01.mjs')"
ego-browser nodejs -e "await import('file:///C:/Users/vigna/ego/spec-revision-blankrows-20261210/round-03.mjs')"
```

地址：`http://localhost:5173/#/panelx/list/RD_SPEC_DOC?docNo=SD-2026-10-0005`（本机正式库，已归档只读单）。

## 实测结果

| 轮次 | 结果 |
|---|---|
| round-01 | 修订记录表内可见行 **20**（标题行 + 表头 + **18 行数据行**），最后一行序号 18，**没有**「—」空表行（改前是 1 行「—」） |
| round-03 | 表格底部与纸页底部对齐（`overflowPastPage = 0`），18 行正好铺满一整张 A4 |

截图：`round-01.png`（改后）。
