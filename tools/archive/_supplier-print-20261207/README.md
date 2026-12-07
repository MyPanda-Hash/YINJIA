# _supplier-print-20261207 — 供应商采购打印·日期过滤 + 合单送货单 取证

用户口径与实现见 `docs/development/供应商采购打印-日期过滤与合单送货单-20261207.md`。

## 目录

- `ego/round-01..23.mjs|png`：ego 浏览器逐轮脚本与截图（8091 源码实例）。
  - round-04/06：左栏日期范围显示 `2026-01-01 ~ 2026-12-07`、共有数据 266；
  - round-11/12：打印下拉出现「合单送货单」；
  - round-13：合单送货单选单窗（admin，供应商可筛、过滤已完成默认勾选）；
  - round-14/15：勾 2 张同供应商订单 → 合并弹窗（2 行、赠品数量列、合计 3600）；
  - round-18/19：测试库临时供应商账号登录 → 供应商过滤**锁死**（输入框 0 个、锁定条）；
  - round-20/21/23：供应商权限配置页「默认配置 + 打印日期范围列 + 编辑弹窗」。
- `_q-*.cjs`：接口/库取证脚本（需本机 1433 与 `deploy/config.json` 口令；8091 已停则接口脚本不适用）。

## 复跑要点

1. 起源码实例（8091，避免打断 8090 用户会话）：
   `cd backend; mvn -q -DskipTests spring-boot:run -Dspring-boot.run.arguments=--server.port=8091`
2. 接口计数（正式库只读）：
   `node _q-counts.cjs`（需 8091）→ `todo` 459 / `todo+from 2026-01-01` 266 / 全部 2445。
3. 合单落库（**测试库**，会写 `bl_pu_print`）：
   `node _q-merge.cjs` → 落 `MP-2026-12-0001`、赠品数量 2、来源订单号；
   脚本末尾已自动 `void` 作废清理。
4. 供应商会话（测试库临时候选 `YJ-SX`）：
   `_q-create-sup.cjs` 建 `kblverify` → `_q-supplier-e2e.cjs`（锁定/范围/pref）→ `_q-del-sup.cjs` 删除。

## 已清理

- 测试库临时供应商账号 `kblverify`：已删除（`remaining = 0`）。
- 测试库合单打印记录：已 `POST /px/puPrint/void` 作废（`作废行数 1`）。
- 正式库：只读查询，**未写**任何业务数据（未打印、未保存 pref）。

## 迁移

`tools/migrate-supplier-print-date-gift-20261207.sql` 已 `DbSync run` 到 `HSDZ_MES` 与 `HSDZ_MES_TEST`。
> 注意：本机正式库 `yj_schema_log` 有 8 条历史脚本未记账，裸 `sync` 会先卡在其中一条上
> （`migrate-qc-proc-insp-batch-table-20261111.sql`，对象已存在、重跑撞 schema）。本次只对那一条
> 做了有证据的定向 baseline，其余未动。
