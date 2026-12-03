# _pd-order-filter-20261204 — 订单页签 + 合单生单选单「过滤已完成单据」取证

口径与实现见 [`docs/development/订单列表状态过滤与合单生单选单不过滤-20261204.md`](../../../docs/development/订单列表状态过滤与合单生单选单不过滤-20261204.md)。

## 环境

- 前端 `http://localhost:5173`(vite),后端 `http://127.0.0.1:8090`(rebuild-prod 打的 jar)
- ego 浏览器会话 = `YINJIA-MES·测试库`(`HSDZ_MES_TEST`)
- 数据库探针:`Q.java`(同 `_qc-tcin-paper-20261203/Q.java`),连 `HSDZ_MES_TEST`

## 复跑

```powershell
# 订单左栏两段页签 + 接口分布
ego-browser nodejs -e "await import('file:///D:/YINJIA-main/tools/archive/_pd-order-filter-20261204/round-02.mjs')"
# 合单生单选单:默认隐藏全部完成的单(需先按 q6 造数,验完用 q8 还原)
ego-browser nodejs -e "await import('file:///D:/YINJIA-main/tools/archive/_pd-order-filter-20261204/round-16.mjs')"
```

## 结果

| 验证 | 结论 |
|---|---|
| PU_ORDER 页签 | 未完成(默认)450 张,全是「已审核」;全部 2311(含草稿 105 / 已完成 157 / 已中止 3) |
| SO_ORDER 页签 | 未完成 69,全是「已审核」;全部 266(含草稿 165 / 已完成 32) |
| 供应商采购打印 | 同款两段页签(状态行按 `PanelAliases` 折到 PU_ORDER):未完成 450 / 全部 2311 |
| 检验单族回归 | QC_FIRST_INSP:`todo=1(草稿) / done=0 / all=1` —— 与改动前一致 |
| 未登记面板 | PURCHASE_IN 传 `_statusTab=todo` ⇒ 仍 464 条(键被忽略,数据不会被静默筛掉) |
| 选单不过滤(整单全完成) | `includeDone=false` ⇒ 该单消失(本页 32→31);`true` ⇒ 在,3 行全「已完成」 |
| 选单不过滤(部分完成) | 两种模式都在(第 3 行还有 500 未入库),另两行逐行标「已完成」 |
| 界面级 | 默认(勾着「过滤已完成单据」)「本页 0 张单据」(候选全被剔除)→ 取消勾选后「本页 2 张 / 4 明细行」 |

## 造数与还原

测试库 `bl_pu_order.行未执行数量` 整列为 NULL(金蝶回填在此库没跑过),所以「已完成」行在测试库天然不存在。
为了让过滤可验,对 `YJ-20261012-07` 做了三点一次性造数并**已还原**:

| 脚本 | 动作 | 用途 |
|---|---|---|
| `q6-fixture-alldone.sql` | 该单三行 `行未执行数量 = 0` | 整张单「全部完成」 |
| `q7-fixture-mixed.sql` | 1/2 行 = 0,3 行 = 500 | 部分完成,仍应可选 |
| `q8-restore.sql` | 恢复为 `NULL` | 收尾;末尾自检 `非空行未执行数量 = 0` 已通过 |

## 踩坑留痕

- 合并工具栏的「生单 ▾」是自绘按钮(`.tb-group > .tb-main/.tb-caret`),不是 el-dropdown:
  要点 **`.tb-caret`** 才展开,菜单项是组内 `.tb-menu .ctx-item`(「批量生单」「合单生单」)。
- 测试库没有「已完成」行不是代码问题,是 `行未执行数量` 整列 NULL —— 判定 `kdUnInbound` 为 null 时
  一律不标「已完成」(旧的/未接金蝶回填的单不能凭空变成完成)。
