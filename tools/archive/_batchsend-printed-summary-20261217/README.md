# 分批送料 · 已打印相同行号汇总与展开明细（2026-12-17）

## 用户口径

> 「已打印的相同行号能不能先做个汇总，有个扩展点击可以看所有的详情。」

## 实现

- `frontend/src/core/selection/batchPrintedGroups.js`：纯逻辑（分组 / 汇总 / 折叠展开拍平 / 求和去浮点）。
- `frontend/src/core/selection/batchPrintedGroups.test.js`：单测 + 组件接线 / 多语言守卫。
- `frontend/src/core/views/BatchSendDialog.vue`：
  - 「已打印待生单」层按**订单行**（隔离行 lineKey 去掉 `@打印行id`）分组；
  - 同组 ≥ 2 行 ⇒ 默认折叠成一行汇总：行号、物料、数量/已送/已退回/剩余/可送上限求和，批次数 `N 个批次`、打印单数、最近打印时间；
  - 点击**行号**上的箭头展开 / 收起全部批次明细，单行组不折叠；
  - 勾选批次跨折叠保留（`reserve-selection`），折叠后合计 / 生单仍认已勾选的批次；
  - 汇总行的金蝶未入库 / 占用数量取订单行级首行，不重复求和。
- 10 个语言包补齐 5 条词条；`npm.cmd run build` 通过，`frontend/dist` 已同步 `backend/src/main/resources/static`。

## 验证

- 单测：`node --test src/core/selection/batchPrintedGroups.test.js src/core/selection/pickRowStyle.test.js src/core/selection/occupiedDocsJump.test.js` → 20/20 PASS。
- 全量单测：3141 PASS / 1 FAIL（`recordSheetConfigs.livedb.test.js` 的 `RD_EXTRA_REC_FILE` 活库漂移，与本次改动无关）。
- 构建：`npm.cmd run build` 成功。
- 浏览器实测（`http://localhost:5173`，测试账套 + 临时标签）：
  - 折叠态：`2 个批次`、数量/剩余/可送上限合计 `1500`、打印单 `2 张打印单`；
  - 展开态：汇总行下方出现 `20261217-95`（1000）与 `20261217-96`（500）两条明细；
  - 勾选 1000 的批次后合计从 4900 → 5900；收起再展开勾选仍在。
- 造数已清理：`MQ-TEST-GRP-20261217-01/02/03`，SQL 复核 `head_left=0 / line_left=0`。

## 环境

- Vite dev 服务已启动并保持运行：`http://localhost:5173`。
- 截图：`collapsed.png` / `expanded.png` / `collapsed-selected.png` / `final-expanded.png`。
- 脚本：`round-*.mjs`；临时标签造数/清理 SQL 同目录保留备查。
