# 功能性滤效「4.数据结论」保存不上（2026-12-22）

客户截图见 `customer-shot.png` / `crop-top.png` / `crop-bottom.png`：功能性滤效
（`RD_FILTER_EFF`）纸面「4.数据结论」填了内容，点保存/重开后空白。

## 根因

- 纸面 `frontend/src/core/views/DataRecordSheet.vue` 的「4.数据结论」绑定 `head['数据结论']`；
- 物理列 `rd_filter_eff_head.数据结论` 早由 `migrate-server-parity-20260928.sql` 加过，但
  **`yj_field` 里从来没有 `RD_FILTER_EFF` 的「数据结论」字段**（commit `4c5eb43a19`
  只给前端加了区块，没补元数据）；
- 于是：保存 `ButtonService.save → labelsToCols(def.fieldsAt("header"), head)` 只认
  `yj_field` 登记过的 label ⇒ 值被静默丢弃；读取 `QueryService.selectCols(def.fieldsAt("header"))`
  也不取这一列 ⇒ 重开永远空白。其余 7 张数据记录表的结论字段（`数据结论` / `测试结论` /
  `实验结论`）都有 `yj_field` 登记，唯独本面板漏了。

## 修复

- 新增 `tools/migrate-rd-filter-eff-conclusion-20261222.sql`（已登记 `tools/db-migrations.txt`）：
  幂等补物理列 + 列中文注明 + `yj_field`（`header` / `seq=320` / 文本 / 可编辑 / 可见 / 非必填）
  + `en` 译名 `Data Conclusion`（原表里该译名还是中文占位）。
- 前端**零改动**（纸面本来就在渲染与绑定，缺的是元数据）。
- 新增守卫 `frontend/src/core/views/dataRecordSheetKeys.test.js`：把 `DataRecordSheet.vue` 里
  硬编码的抬头/明细数据键与 `rdPanelLabels.fixture.json`（`RD_FILTER_EFF`）比对，缺一个就红；
  `fixture` 只最小补了 `数据结论` 一项（整文件重跑生成器会带出其它面板的存量漂移，未采用）。

## 验证

- 两账套各执行 `DbSync.java run migrate-rd-filter-eff-conclusion-20261222.sql` → `[OK] 7 batches`；
  两库 `yj_field` 均有 `RD_FILTER_EFF / 数据结论 / header / seq=320 / editable=1 / visible=1`，
  `COL_LENGTH('rd_filter_eff_head','数据结论')=4000`，`en=Data Conclusion`。
- 接口回读（`roundtrip.mjs`，`YJ_TEST`）：新建 → 保存带 `数据结论` → `queryFormDataList`
  回读一致 `PASS`；测试单 `FE-2026-12-0001/0002` 已硬清（头 2 / 状态 2 / 审批 1 / s_allno 2）。
- ego 浏览器实测（`ego/round-05`~`08`，`8090` + `YJ_TEST`）：新增 → 填「4.数据结论」→
  「保存为草稿」→ 刷新后回显一致，见 `ego/round-08-conclusion.png`；测试单 `FE-2026-12-0001`
  已硬清（头 1 / 状态 1 / s_allno 1，其余 0）。
- `node --test`（frontend）全量 3294 通过 / 0 失败；`DbNormAudit` 两库仍为改动前同样的
  `FAIL-7`（存量问题，失败清单无 `RD_FILTER_EFF` / `数据结论`）。

## 现场

现场服务器只差跑这一条迁移；`PanelRegistry` 元数据缓存 ≤30s 自动 reload，不需要换 jar/重启。
