# _menu-override-audit-20261201 —— 服务器左栏「不合格品处理单(来料)」仍挂在智能供应链的定位与修复

## 现象（2026-12-01 用户报障）

服务器 `36.140.66.163:8090` 上，`QC_TC_IN` 仍显示为「特采单」、仍挂在
**智能供应链 > 采购管理 > 单据**；而代码与迁移脚本（`migrate-qc-ng-disposal-20261128.sql`）
早就把它正名为「不合格品处理单(来料)」并迁到 **品质管理 > 来料品质**。

## 结论：不是脚本没跑，是「菜单覆盖表」把旧位置钉住了

| 层 | 真源 | 当时状态 |
|---|---|---|
| 面板元数据 | `yj_panel.panel_name / module_group` | **已迁移**：`/api/sys/role/2/panels` 返回 `QC_TC_IN = 不合格品处理单(来料)`，模块 = 品质管理 |
| 左栏菜单 | 代码基线 `frontend/src/business/menus.js` **+** 库覆盖表 `yj_menu_node`（`business/menuOverrides.js` 合并，**有覆盖行就以覆盖行为准**） | **没跟上**：`yj_menu_node.menu_code='qcTcIn'` 一行仍是 `parent_code='purchaseDoc'`、`title=特采单`、`updated_at=2026-11-23 09:41:49` |

覆盖行的来历：2026-10-23 上线「系统管理平台 · 菜单设计」，
`MenuNodeService.replaceAll` 是**整表替换**（先 DELETE 再全插）；2026-11-23 09:41 保存过一次，
把当时整棵树 **226 个节点**的名字/上级/排序全部落库 ⇒ 此后代码里改菜单名或搬位置，界面**一律不变**。

## 漂移清单（2026-12-01 实测，全表 226 行）

| menuCode | 代码基线 | 库里（旧） |
|---|---|---|
| `qcTcIn` | `incoming` / 不合格品处理单(来料) | `purchaseDoc` / 特采单 |
| `materialOut` | 生产领料单 | 材料出库单 |
| `materialOutDetail` | 生产领料单明细表 | 材料出库单明细表 |
| `materialOutStats` | 生产领料单统计表 | 材料出库单统计表 |
| `prodPickList` | `invDetail` / 生产领料明细表 | `invAcctDoc` / 生产领料明细表 |
| `prodRetList` | `invDetail` / 生产退料明细表 | `invAcctDoc` / 生产退料明细表 |
| `rdProductFlow` | 产品文件流程管控 | 产品进度查询 |

（其余 219 行与代码基线一致；无 `hidden`、无 `isNew`，说明 11-23 那次是**纯快照**，没有人工定制。）

## 处置（2026-12-01 13:47，服务器正式账套）

走应用自己的接口（与「菜单设计」保存同一条路）：`GET /api/sys/menu/nodes` 取 226 行 →
剔除上述 7 行 → `POST /api/sys/menu/nodes` 回写 219 行。
被剔除的 7 行没有覆盖行了，前端按**代码基线**渲染（`applyMenuOverrides` 的口径：库里没有的节点一律按代码显示）。

修复前快照：`before-nodes.json`（226 行，可原样 POST 回去回滚）。

## 复跑 / 复核

```powershell
# 1) 取服务器覆盖行(admin/123456)
#    GET http://36.140.66.163:8090/api/sys/menu/nodes  → 存成 menu-nodes.json(UTF-8)
# 2) 与代码基线比对:漂移应为 0 条
node tools/archive/_menu-override-audit-20261201/audit.mjs <menu-nodes.json>
```

界面取证（ego，脚本见 `ego/`，截图同名 `.png`）：

| 轮次 | 结论 |
|---|---|
| `round-04` | 品质管理 > 来料品质 浮层含 **不合格品处理单(来料)** |
| `round-05` | 智能供应链 > 采购管理 浮层已**没有**「特采单」 |
| `round-06` | `#/panelx/list/QC_TC_IN` 列表页标题 = 不合格品处理单(来料)，2 条数据 |
| `round-07` | WMS管理 > 库存核算 浮层 = **生产领料单/生产退料单**（不再是材料出库单/生产退料单） |

## 待办（防复发）

`replaceAll` 整表保存 = **保存一次冻结一次**。建议二选一（未实施）：
① 前端「菜单设计」保存时只回传**与代码基线不同**的行；② 保存成功后提示
「本次把 N 个节点的名称/位置固化，此后代码改动将不再生效」，让人知道自己在冻结什么。
