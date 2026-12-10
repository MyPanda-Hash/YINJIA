# _delivery-duedate-20261216 — 送货单(无金额)去掉「交期要求」列的取证

口径(2026-12-16 用户原话):「供应商打印无金额送货单的时候不要交期要求那一行,有金额那一行保持不变」

## 一、结论(纸面表头,ego 浏览器 DOM 取数)

| 版式 | 表头 | 交期要求 |
|---|---|---|
| 送货单(无金额,单张) | 物料编码 / 物料名称 / 粉料规格及要求 / 单位 / 数量 / 备注(**6 列**) | ❌ 无 |
| 送货单(无金额,合单) | 订单编号 / 物料编码 / 物料名称 / 粉料规格及要求 / 单位 / 数量 / 备注(**7 列**) | ❌ 无 |
| 银嘉采购订单(有金额) | 物料编码 / 物料名称 / 粉料规格及要求 / 单价 / 单位 / 数量 / 小计 / **交期要求** / 备注(**9 列**) | ✅ 在(日期照印) |

⚠ 纸上仍能在**注意事项第 1 条**里看到「…视为同意我方交期要求…」四个字 —— 那是两版共用的固定条款,
用户只要求"有金额保持不变" ⇒ 不动。所以验收看**表头单元格**,不要用全文搜索判断。

## 二、复跑方法

```powershell
# ① 落三张纸面 HTML(不起浏览器,直接调 print-formats,window/document 打桩)
node tools/archive/_delivery-duedate-20261216/gen.mjs
#   输出: a-noamount.html / b-merged.html / c-amount.html + 每张的表头数组

# ② ego 浏览器打开三张纸面、截图并回读表头(不点 window.print,避免系统打印框挡流程)
ego-browser nodejs -e "await import('file:///C:/Users/Lenovo/ego/delivery-duedate-20261216/round-01.mjs')"
```

`round-01.mjs` 的输出即 §一 的表头(本次实跑结果标在上表)。

## 三、文件

| 文件 | 说明 |
|---|---|
| `gen.mjs` | 打样脚本:三张纸面落静态 HTML + 打印表头数组(打桩口径与 `frontend/src/business/print-formats.test.js` 一致) |
| `a-noamount.html` / `b-merged.html` / `c-amount.html` | 三张纸面(可直接浏览器打开肉眼看) |
| `shot-a-noamount.png` | 送货单(单张):6 列,「总计」跨 4 列 + 数量 + 1 空格,无多出边框 |
| `shot-b-merged.png` | 送货单(合单):7 列,抬头带合单张数 |
| `shot-c-amount.png` | 银嘉采购订单:9 列,**交期要求在**(有金额版未动) |
| `shot-panel-puorder.png` | 说明弹窗为什么没有页面证据:5173 当前会话登录的是**测试库**(`YINJIA-MES·测试库`),`采购订单` 0 张 ⇒ 工具栏没有打印按钮 |
| `round-01.mjs` | ego 脚本(纸面三连截图 + 表头/首行取数) |
| `round-02.mjs` | ego 脚本(想在界面上开打印弹窗核对;本次因测试库 0 张单据没打开成) |

## 四、弹窗侧怎么验的

打印弹窗(`PurchaseOrderPrintDialog.vue` / `MergedDeliveryNoteDialog.vue`)这一轮**没有**页面级截图:
会话语种/库别是「测试库」(`YINJIA-MES·测试库`,5173 与 8090 共用同一份登录 cookie),`采购订单` 0 条 ⇒
工具栏不出「打印采购订单 ▼」,而**切登录工厂会改共享 cookie、打断用户正看的会话**,造数又要走审批+清理,
故弹窗按**源码级守卫 + 打包产物**两路钉住:

1. `frontend/src/core/views/deliveryNoteDueDate.test.js`:
   ① 单张弹窗该列必须带 `v-if="showAmount"`(无金额收起、有金额保留);
   ② 合单弹窗该列整列删除、行对象不再带 `预计到货日期`。
2. 打包产物核对(8090 现役 `assets/PanelxList-*.js`,弹窗与打印记录明细都在这个 chunk 里):
   `交期要求` **恰好出现 2 次** —— 一次是主表那列、编译成条件渲染(`M.value?s(),w(ct,{…}):C("",!0)`,
   `M.value` = `showAmount`),一次是**打印记录明细**里那列(数据视图,刻意保留);
   合单弹窗那一列已经不在。
3. 纸面列数另有 `frontend/src/business/print-formats.test.js` 的「送货单(单张 + 合单)去掉交期要求列」一条
   钉住(6 / 7 / 9 列 + 合计行格数 + 补空行格数)。

