# 历史送货单打印:点单号/物料 → 进那张采购订单(2026-12-15)

用户口径(原话):
> 「点击后要进入对应界面的,能够查看对应的物料采购订单信息」

## 改了什么

| 位置 | 改动 |
|---|---|
| `SupplierDeliveryNotePrint.vue` | 「采购订单号」不再是纯文本,改成**蓝色链接**(tooltip「查看这张采购订单」);**物料编码 / 物料名称**也是链接(tooltip「查看这个物料的采购订单」)⇒ 点哪个都能进那张采购订单 |
| 跳转 | `openOrder(docNo)` → `router.push({ path: '/panelx/list/PU_ORDER', query: { docNo } })` —— **用 `?docNo=`**(`?focus=` 只在本面板已加载的行里按单号找,跨面板定位不到,见 `panelxDocNoJump.test.js`) |
| 行级订单号 | 合单送货单里不同行可能来自**不同**采购订单 ⇒ 新增 `orderNoOf(row)`:`row['采购订单号'] || row.orderNo`(行上优先,单头兜底) |
| 后端 | `SupplierPortalService.deliveries` 的明细查询加 `LEFT JOIN bl_pu_order o ON o.id = l.[采购订单行id]`,带出行级 `[采购订单号]` + `[订单行号]`(`bl_pu_print` 只有 `采购订单行id`,没有订单号) |
| 行点击 | 仍是「选这一张单」(打材料码),链接用 `@click.stop` 不会误触选中 |
| 词条 | `en.js` 补 3 条:查看这张采购订单 / 查看这个物料的采购订单 / 这一行没有关联采购订单 |

## 实测(ego,8090 新包)

| 截图 | 内容 |
|---|---|
| `j5-links.png` | 测试库造 3 张单:共 3 张送货单、**11 个链接**(单号 + 每行物料编码/名称) |
| `j6-order.png` | 点物料/单号 → `#/panelx/list/PU_ORDER`,打开 **采购订单 `YJ-20261012-11`** 界面,明细里就是这些物料(物料编码/名称/规格/单位/数量/金蝶已入库/未入库) |

接口数据核对(sqlcmd,造的单):

```
MP-T26-0001 | 行 4834 | 订单 YJ-20261012-09 | YJ-AJ-009
MP-T26-0002 | 行 4904 | 订单 YJ-20260930-02 | YJ-AJ-009
MP-T26-0002 | 行 4905 | 订单 YJ-20260930-02 | YJ-AJ-018
MP-T26-0003 | 行 4827 | 订单 YJ-20261012-11 | YJ-KBL-002
```

> 测试库造的数**已清理**(`bd_pu_print` 里 `MP-T26%` = 0)。
> ⚠ 正式库那个页面(用户截图)在 8090 上要切「登录工厂 = YINJIA-MES」才看得到;我这边没切会话,
> 所以界面取证用的是测试库造的同类数据(同一份代码路径),正式库的数据形状用上面的 SQL 核对。

## 复跑

```powershell
sqlcmd -S 127.0.0.1 -U yinjia -P *** -d HSDZ_MES_TEST -C -f 65001 -i tools\archive\_sdn-order-jump-20261215\fixture.sql
ego-browser nodejs -e "await import('file:///D:/YINJIA-main/tools/archive/_sdn-order-jump-20261215/r3.mjs')"
# 清理
sqlcmd ... -Q "DELETE FROM bl_pu_print WHERE [单据编号] LIKE N'MP-T26%'; DELETE FROM bd_pu_print WHERE [单据编号] LIKE N'MP-T26%';"
```

`r1/r2` 是探路轮次(测试库没有数据 / 工厂切换没点开),`r3.mjs` 是最终那两张图。
