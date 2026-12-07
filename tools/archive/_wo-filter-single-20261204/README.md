# 生产工单筛选:状态并成一组(2026-12-04)

## 用户口径

> 「这个状态全都在一列内容，不需要分开，快速修改完测试一下就行」

截图里筛选弹层把状态拆成「工单状态」「排产状态」两段标题、两组单选。两组其实都判同一个字段
`生产状态`（`未完工/已完工` 看是否 = `完工`，`已排产/未排产` 看是否 = `未排产`），属于同一列内容，
所以并成**一组单选**：`全部 / 未完工 / 已完工 / 已排产 / 未排产`。

## 改动

文件：`frontend/src/views/modules/plan/WorkOrderList.vue`

| 位置 | 改前 | 改后 |
|---|---|---|
| 弹层 | 两组 `el-radio-group`（`stateFilter` + `schedFilter`），两段标题 | 一组 `el-radio-group`（`statusFilter`），标题「状态」，5 个候选同排 |
| 弹层宽度 | `:width="300"` | `:width="340"`（5 个候选一行放得下） |
| 按钮文案 | 两组拼 `未完工 · 已排产` | 当前单选值 |
| 「当前结果 N 条」 | `rows.length`（拉到的总行数，筛成 0 行时也照旧显示总数） | `filtered.length`（筛选后的行数，与表格一致） |

判据不变（`filtered` 里四条 if 只是换了变量名）：`未完工` = 生产状态 ≠ 完工；`已完工` = 生产状态 = 完工；
`未排产` = 生产状态 = 未排产；`已排产` = 生产状态 ≠ 未排产（后端 `PlangStatus` 把「生产线为空」判成未排产）。

护栏：`frontend/src/views/modules/plan/prodFixes20261203.test.js` ③ 改成
「弹层里只留 1 组单选 + 5 个候选 + 不再出现『排产状态』一段 + 当前结果按 filtered 计数」，
`node --test src/views/modules/plan/prodFixes20261203.test.js` 3/3 通过。

## 验收（5173 源码版 · ego-browser · admin / YJ）

`round-03.mjs` 逐项点选，读数见下表（表内两行 生产状态 都是 `未完工`）：

| 点选 | 按钮文案 | 当前结果 | 表体行数 |
|---|---|---|---|
| （初始） | 筛选：全部 ▾ | 2 条 | 2 |
| 未完工 | 筛选：未完工 ▾ | 2 条 | 2 |
| 已完工 | 筛选：已完工 ▾ | 0 条 | 0 |
| 已排产 | 筛选：已排产 ▾ | 2 条 | 2 |
| 未排产 | 筛选：未排产 ▾ | 0 条 | 0 |
| 全部 | 筛选：全部 ▾ | 2 条 | 2 |

版面：`popover-default.png`（默认全部）、`popover-picked.png`（点未完工）。弹层 340×108，
5 个候选同一行（y 都是 293），最右「未排产」右边界 1115 < 弹层内容右边界 1152，不出框。

复跑：

```powershell
ego-browser nodejs -e "await import('file:///C:/Users/vigna/ego/wo-filter-single-20261204/round-03.mjs')"
```
