# _delivery-note-rework-20261207 — 合单送货单按图三改版

对应文档：`docs/development/供应商采购打印-日期过滤与合单送货单-20261207.md`（§二.7）

## 用户口径（三张截图）

1. 「赠品单独占一行」—— 纸面不再用「赠品数量」列；
2. 「打印不需要已完成这个状态，都是可以加入的」—— 选单不过滤已完成；
3. 「打印也和合单生单一样，需要可以再加入订单」—— 弹窗内「选择单据」；
4. 「单据分离也一样，和图三一样。也要可以叉掉单据」—— 按订单分组，单据头/行首可删。

## 实现

- `frontend/src/business/print-formats.js`：`printPuOrderNoAmount` / `printPuDeliveryNoteMerged`
  把每行赠品拆成独立行（数量 = 赠品数量，备注带「赠品」），并进合计与二维码；不再有赠品列。
- `MergedDeliveryNoteDialog.vue`：按订单分组（订单头 + 明细表），单据头「✕ 删除本单」、行首「✕」；
  顶部「选择单据」内嵌 `MergePickDocsDialog(mode=delivery)`，续选只补没有的明细；
  清空后再「全选」按剩余可打补数量；没有未打印量的单不建空分组。
- `MergePickDocsDialog.vue`：delivery 模式隐藏「过滤已完成单据」、`includeDone=true`、
  选单行不剔除 `已完成`；能不能打印由弹窗按「剩余可打」判断。
- `PanelxList.vue`：把 `panelCode` / 左栏日期范围传给合单送货单弹窗（续选用）。

## ego 实测（生产 8090，admin / PU_ORDER）

- 打印 → 合单送货单：选单窗**没有**「过滤已完成单据」，提示「不过滤已完成…」；
- 选 1 张 → 合并弹窗：按单分组、按钮 `选择单据 / ✕ 删除本单 / 全选 / 清空 / 确定并打印`，
  行首有「✕」，提示「赠品在纸上单独占一行」；
- 「选择单据」能再次打开选单窗（两个弹窗同时在）；
- 清空 → 全选：本次送货数量回到 4500（不是 0）；
- **未点「确定并打印」**，未产生打印记录。

截图：`delivery-round-08.png`（合并弹窗）、`delivery-round-09.png`（续选窗）、`delivery-round-10.png`（全选补数量）。
脚本：`round-01..10.mjs`（ego-browser nodejs 可复跑；账号 admin/123456，YJ 正式库）。
