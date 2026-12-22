# 供应商打印材料码按送货单 + 送货单重打多份(2026-12-22)验证

用户口径:「供应商打印材料码必须根据送货单来打印（现在没有显示已经打印的送货单）。
还有图三可以补打印几张」

## ego 实测(8090,YJ_TEST,admin)

测试库临时造了一张送货单 fixture:
`MP-TEST-LABEL-20261222-01` / `PO-2026-11-0012` / 无金额 / 行 id 5275 / 数量 40;
验证后已删除(**head/line 残留均 0**)。

- `ego/round-13-material-label-delivery-qty40.png`:
  供应商采购打印 → 打印材料码:来源区「已打印送货单（可据此打材料码）」1 条,
  自动带入 `MP-TEST-LABEL-20261222-01`;本次打印数量 **40.00(锁定)**,
  不再因订单剩余可打 0 被夹成 0;批次号可改、每箱数量可填。
- `ego/round-14-reprint-copies-prompt.png`:
  打印订单无金额 → 本版式已打印出现 `MP-TEST-LABEL-20261222-01`;
  点「重打」弹出「请输入要补打的份数（1~50）」,默认 1;点取消未实际出纸。
- `ego/round-15.mjs`:直接调 `POST /px/puPrint/reprint {docNo, copies:3}` →
  `code=200, 本次份数=3, 打印次数=4`。
- `ego-tail/round-01-label-reprint-copies.png`:
  打印材料码 → 已打印记录 `MQ-2026-11-0008` 点「重打」→ 弹出
  「请输入要补打的份数（1~50）」默认 1(未实际出纸)。
  材料码补打份数按原每箱数量重新摊卡,**尾箱(数量低于每箱数量)仍单独一张**;
  单测 `supplierLabelByDeliveryNote.test.js` ⑦/⑧ + `materialCardSplit.test.js` 覆盖。

## 说明

- 早期几轮(round-01..05)浏览器加载的是上一次构建的旧 chunk,所以仍显示 0.00;
  `round-12.mjs` reload 后确认加载 `index-Bunn35g8.js` / `PanelxList-B8gFbl-o.js`,
  `round-13` 起为最终结果。
- 本轮无迁移。后端编译/前端构建与单测结果见任务文档。
