# 不合格品处理单(来料)申请人签名日期默认「填单当天」(2026-12-04)

## 用户口径

> 「这个日期设成默认为填单当天」（截图红框 = 纸面「特采理由」那一行右端的
> `申请人：　年　月　日`）

## 结论 / 改法

- 那一格在版式里是 `docSheetConfigs.QC_TC_IN` 特采理由行的 `dateKey`，落库字段
  **`特采理由日期`**（`yj_field`：place=header、hidden=1、editable=1；纸面渲染成三段
  年/月/日，存储格式 `YYYY-MM-DD`）。
- 默认值加在**唯一真源** `frontend/src/core/panel/docDefaults.js` 的 `DOC_DEFAULTS`：

  ```js
  QC_TC_IN: [['特采理由日期', '@today']],
  ```

  与 `QC_INSP_REC` 的「检验日期=@today」同款：**仅空值时带出、用户可改**，
  不锁只读（这是申请人签名日期，不是审批落款）；已填过的日期不覆盖。
- 生效点：`PanelxList` 的 `applyDocDefaults` watch（`isApprovalDoc && draftEditable`），
  以及 `NewVoucherDialog` 的新增路径 —— 两条都在「新增/打开可编辑草稿」时触发。
- 落库路径无需改动：`currentFormData()` 提交整份表头，后端
  `ButtonService.labelsToCols` 对 hidden 字段「有值就写、只拒绝空串清空」，
  故该列会被真正写进 `qc_tc_in.特采理由日期`。

## 验证（ego 浏览器，实测）

| 场景 | 证据 |
|---|---|
| 正式库（5173）打开旧草稿 `TCI-2026-10-0001`（日期本是 NULL）⇒ 纸面自动显示 `2026 年 12 月 04 日`，未手敲 | `round-07-draft-full.png` |
| 测试库（8090）**新增**空白草稿 `TCI-2026-12-0001` ⇒ 日期自动 `2026/12/04`；点「保存为草稿」后查库 `特采理由日期 = 2026-12-04` | `round-10-newsave.png` + `Q4.java` 输出 |
| 其它签核格（产品开发部/品质部/销售部/研发 的 年 月 日）不受影响，仍为空 | 同上截图 |

- `frontend/src/core/panel/docDefaults.test.js` 新增断言：空白单带出当天、已填日期不被覆盖、
  键必须是「特采理由日期」。
- 全量前端单测：`cd frontend && npm test` → 2708 条里 5 条红，全部是
  `活库可连通 / RD_ 命名空间…` 这几条**需要活库凭据**的守卫（本机未设 `YINJIA_SQL_PASS` 时必红），
  与本次改动无关。

## 造数清理

本轮在**测试账套**新建的 `TCI-2026-12-0001` 已删除（head / status / usage_log 各 1 行，
detail 0 行），见 `Cleanup.java` 输出与 `Q7.java` 复查（残留 = 0）。正式账套全程只读，
未保存任何单据。

## 复跑

```bash
# 只读核对两个账套的单据与日期列
cd tools && java -Dstdout.encoding=UTF-8 -cp lib/mssql-jdbc.jar archive/_tcin-date-default-20261204/Q.java

# 界面复验（需 5173 / 8090 在跑）
ego-browser nodejs -e "await import('file:///D:/workspace/yinjia/tools/archive/_tcin-date-default-20261204/round-07.mjs')"
```
