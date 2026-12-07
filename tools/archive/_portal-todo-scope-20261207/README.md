# 门户「待办」下拉的分发口径取证（2026-12-07）

## 问题

用户看「待办」铃铛（截图：账号 `user`、`全部 16 项`、全是「产品信息表 PI-2026-12-00xx 待审批」），
问：这些信息是**按账户权限分发**，还是**所有人都看到同一份**？

## 结论（一句话）

按权限分发，但**只分到「面板」这一层**：判据 = 该账号角色在 `yj_role_panel` 上有没有这张面板的
`can_approve='Y'`（= 权限界面勾了「审批」）。**同一面板的所有审批人看到的清单完全相同**，
不存在「这张单派给某个人」的概念。

## 代码链路（唯一实现）

| 环节 | 位置 |
|---|---|
| 前端下拉 | `frontend/src/layout/NoticeCenter.vue`（`types` 里 `todo`；`load()` 直接渲染接口返回，无二次过滤；角标 = 列表长度） |
| 接口 | `GET /api/portal/notice/list?type=todo` → `PortalController.noticeList`（账号取 `authentication.getName()`） |
| 角标 | `GET /api/portal/badge` → `PortalNotificationService.badge(user)`，与列表同源 `todos(userName)` |
| 取数 | `PortalNotificationService.todos(userName)` → `approverPanels(userName)` |

`approverPanels` 口径：`yj_user.is_admin='Y'` ⇒ `["*"]`（不过滤，全库待审单都看得到）；
否则 `SELECT rp.panel_code FROM yj_role_panel rp JOIN yj_user u ON u.role_id=rp.role_id
WHERE u.username=? AND rp.can_approve='Y'` ⇒ 拼成 `AND panel_code IN (...)`。

待办三态：`pending='Y'`（待审批）/ `modify_state='R'`（待修改审批）/ `deleting='Y'`（待删除审批），
各自 `TOP 100`，均排除 `canceled='Y'`。

`can_approve` 由权限界面写：`SysAdminService.saveRolePanels` ⇒ `perms.contains("audit") ? "Y" : "N"`。

## 三处**不参与**过滤（关键）

1. `yj_doc_status.pending_by` = **提交人**，只在文案里显示「提交人「X」已提交…等待当前账号审批」，
   不是"该谁审"，SQL 里没有它做条件；
2. `approve_node` / `l2_approver`（两级审批）、会签人、审批组 —— 都没进这条 SQL。
   所谓「审批组」只是前端工具栏的按钮分组（`PanelConfigService`），不是审批人名册；
3. `yj_panel.config` 的 `approvalNotify`（账号数组）**只收窄「消息」页签的收件人**，
   不影响「待办」（`MessageService.approvalNotifyTargets` 的注释已写明两者刻意分开）。
   现网只有 `QC_INSP_REC` / `QC_SELF_INSP_REC` 两张面板配了它。

## 实测（本机两账套，只读）

运行：

```powershell
java -cp tools/lib/mssql-jdbc.jar tools/archive/_portal-todo-scope-20261207/TodoScopeProbe.java HSDZ_MES_TEST
java -cp tools/lib/mssql-jdbc.jar tools/archive/_portal-todo-scope-20261207/TodoScopeProbe.java HSDZ_MES
```

- 账号 `user`（真名「屏幕演示」，role_id=2）：**审批权面板 39 个**、可见面板 196 个
  ⇒ 观感上"什么都能看到"，是权限配得宽，不是逻辑不分发；**没有 `can_approve` 的账号待办恒为 0**
  （方法在 `panels.isEmpty()` 时直接 return）。
- 管理员（`admin` / `zjl`）走 `"*"`：正式库应看到 8 项、测试库 13 项 = 全库待审单。
- 每条待审单的实际可见账号数（`todoScopeProbe` §8）：

  | 账套 | 单据 | 可见账号数 |
  |---|---|---|
  | 正式 | `RD_APPROVAL LXA-2026-11-000x`（6 张） | 10 |
  | 正式 | `PURCHASE_IN PI-2026-11-0005` | 7 |
  | 测试 | `RD_INSP_PLAN` / `QC_BHC` / `RD_MOLD_PROC` / `QC_INSP_REC` 等 | 10 |
  | 测试 | `FINISH_IN FI-2026-11-0004` | 7 |

  ⇒ 一条待办不是"一个人的"，而是**该面板所有审批人 + 全部管理员**各看一份同样内容。
- 「产品信息表 RD_PROD_INFO」当前有 **11 个账号**可审批：admin、zjl、chengxing、chenxiuli、cmj、cp、
  fm、hunliao、qietan、user、zuzhuang ⇒ 这 11 人看到的 PI 待办完全一致。

> 截图那几张（`PI-2026-12-0027` / `-11-0148` / `-11-0150` / `-11-0048`）在本机两套库里
> `yj_doc_status` 已查不到，说明截图不是本机当前数据（服务器账套 / 当时状态已变）。
> 口径不受影响：取数只有 `PortalNotificationService` 一处。

## 附带发现（口径不一致，未改）

首页「质量与待办监测 → 流程待办」卡（`frontend/src/views/dashboard/index.vue`）取
`GET /api/shell/dashboard/stats` → `DashboardStatsService.todos()`：**不看账号**，全员同一份，
而且只算 `pending='Y'`，不含待修改/待删除申请。与铃铛待办（按权限 + 三态）口径不同。

## 若要"只有该审的人看到"

系统目前没有「按单指定审批人」的数据，最小改法是在 `approverPanels` 之后再按
`yj_doc_status` 上的审批人/审批组做一层收窄（先补该字段的写入点），
或复用 `yj_panel.config` 里 `approvalNotify` 那种账号数组先例做「待办收件人」。
