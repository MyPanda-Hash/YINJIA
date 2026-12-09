# jxg(蒋小刚)在「生产领料单」看不到「审核」按钮 —— 排查取证（2026-12-09）

## 结论（一句话）

**不是前端丢按钮，是 jxg 挂的「普通用户」角色在 `MATERIAL_OUT`（生产领料单）这一行没有「审批」权限。**
工具栏按「本面板审批权」整颗渲染：没权就**整颗不渲染**「审核 / 审批通过 / 审批驳回」，只留下「提交审批 / 审批情况 / 弃审」，
所以现场看到的是「审批 ▼ 还在，但找不到审核按钮，审批通过也点不了」。

## 现场库实测（`36.140.66.163:1433` / `HSDZ_MES`）

```sql
SELECT username, real_name, is_admin, role_id FROM yj_user WHERE username='jxg';
-- jxg | 蒋小刚 | N | 2

SELECT role_id, panel_code, perms, can_approve FROM yj_role_panel
 WHERE role_id=2 AND panel_code LIKE 'MATERIAL%';
-- 2 | MATERIAL_OUT        | view,query,add,modify,modlog,del,export,print,field,warn | N
-- 2 | MATERIAL_OUT_DETAIL | 同上 | N
-- 2 | MATERIAL_OUT_STATS  | 同上 | N
-- 2 | MATERIAL_RET        | 同上 | N   （生产退料单同理）
-- 2 | MATERIAL_RET_DETAIL | 同上 | N
-- 2 | MATERIAL_RET_STATS  | 同上 | N
```

- `perms` 里**没有 `audit`**（也没有 `selfaudit`）⇒ `can_approve='N'`。
- 该角色一共 196 个面板，只有 39 个开了审批 —— 即「所有权限」覆盖的是前 10 个词
  （可见/查询单据/新增保存/申请修改/修改记录/删除申请/导出打印/打印预览/自定义字段/预警配置），
  独缺第 11 个词**「审批」**。
- 生产领料单上真正有审批权的只有三个角色：

```sql
SELECT r.id, r.role_name FROM yj_role_panel rp JOIN yj_role r ON r.id=rp.role_id
 WHERE rp.panel_code='MATERIAL_OUT' AND rp.can_approve='Y';
-- 1042 总经理 / 1043 仓库审核 / 1049 扫码报工领料
```

## 代码位置（为什么是「消失」而不是「灰着」）

| 层 | 位置 | 行为 |
|---|---|---|
| 前端 | `frontend/src/core/views/PanelxList.vue:9296 filterGroups` | `canApprove = user.isAdmin \|\| user.approvePanels.includes(panelCode)`；为假时把 `审核 / 跳检审核 / 审批通过 / 审批驳回` 从动作集里**整条过滤**（`提交审批 / 审批情况 / 弃审` 保留 ⇒ 「审批 ▼」还在） |
| 前端 | `PanelxList.vue:4712 hoistDirectAudit` | 只是把「审核」从审批组提到工具栏单独一颗；前提是它还在动作集里 |
| 后端 | `PanelPermissionService:125-140` | `审核 / 弃审 / 审批通过 / 审批驳回 / 跳检审核` = `audit` 词 |
| 后端 | `SysAdminService:297` | 保存角色面板时 `can_approve = perms.contains("audit") ? "Y" : "N"` |
| 后端 | `ButtonService.requireApprover` | 真闸门：无审批权 → 403「当前用户无审批权限」（所以前端硬加按钮也点不动） |

## 第二轮补充（用户反馈「jxg 是仓管审核、权限全勾了」之后）

用户把「仓库审核」角色的权限**确实勾满了**（现场正式库 role 1043：`MATERIAL_OUT` = `...,audit,...,warn,selfaudit,specapprove`，
`can_approve='Y'`；该角色 WMS管理 41 个面板，与截图里的「WMS管理 41 个面板」完全对上 ⇒ 截图就是现场正式库的仓库审核矩阵）。

**但角色 ≠ 人**：

| 环境 | jxg 的 role_id | 角色 | 仓库审核(1043) 有没有人 |
|---|---|---|---|
| 现场服务器 `36.140.66.163` / `HSDZ_MES`（截图那套，`LL-2026-12-0003` 只在这套里） | **2** | **普通用户** | **0 个用户** |
| 现场服务器 / `HSDZ_MES_TEST` | 2 | 普通用户 | 0 |
| 本机 / `HSDZ_MES` | 1043 | 仓库审核 | 有（jxg 本人） |
| 本机 / `HSDZ_MES_TEST` | 1043 | 仓库审核 | 有 |

现场系统 UI 实测（round-05/06，正式库与测试库同一结论）：

```
jxg  蒋小刚  仓管部  普通用户  启用   编辑 删除
```

—— **仓管部是「部门」，角色仍是「普通用户」**。这大概就是"jxg 是仓管审核"的错觉来源。
角色权限再怎么勾，人没挂到该角色上就一条都拿不到 ⇒ `approvePanels` 不含 `MATERIAL_OUT`
⇒ 审核/审批通过/审批驳回 三颗按钮整颗不渲染。

切换到「仓库审核」的代价（两角色面板差集 89 个）：研发管理 26 / 品质管理 21 / 生产过程 12 / 生产计划 11 /
系统管理平台 2 / ERP系统集成 2 / 其余 15。要两边都保留，只能新建一个「普通用户全部面板 + 出入库单勾审批」的角色。

## 对照实验（本机 8090，正式库 role 1043「仓库审核」有审批权）

`round-01.mjs` 读到的工具栏 / `getPanelConfig` 下发：

- 工具栏文字：`查询 新增 选单▾ 保存▾ 删除▾ **审核** 审批▾ 生单 转ERP▾ 打印▾ 更多▾ 刷新 导入 导出报表`
- 后端 `buttonGroups` 里确有：`{"name":"审核","actions":["提交审批","审批通过","审批驳回","审批情况","弃审","审核"]}`
  （`ensureDirectAuditAction` 补的，源码 `PanelConfigService:875`）

⇒ 同一份前端 + 同一份后端配置，有审批权就有「审核」这一颗，说明代码路径没问题，差异只在权限数据。

⚠ `round-02/03` 两次「在前端 localStorage 里把 `isAdmin`/`approvePanels` 改成无权限」**没能复现**：
页面启动会用登录态的 `userinfo/perms` 覆盖 localStorage，所以前端伪造无效 —— 要真复现必须用一个
「无该面板审批权」的账号登录，或直接看现场 jxg 的页面。**故本条结论的证据是「库里的 can_approve + 代码闸门」，
不是截图复现。**

## 另一个独立因素（同一张截图）

截图里那张 `LL-2026-12-0003` 已经是 **已审核** 状态。就算给了审批权，「审核」也只对**草稿**可用
（`isDisabled('审核') = 状态 !== '草稿'`），已审核的单只能「弃审」。要验按钮请先挑一张草稿单。

## 复跑

```powershell
# 1) 看权限（现场库）
sqlcmd -S "36.140.66.163,1433" -U yinjia -P "***" -d HSDZ_MES -C -W -s "|" -Q ^
 "SET NOCOUNT ON; SELECT rp.panel_code, rp.perms, rp.can_approve FROM yj_role_panel rp JOIN yj_user u ON u.role_id=rp.role_id WHERE u.username='jxg' AND rp.panel_code='MATERIAL_OUT';"

# 2) 看工具栏（本机 8090，有审批权的账号）
ego-browser nodejs -e "await import('file:///D:/YINJIA-main/tools/archive/_jxg-audit-btn-20261209/round-01.mjs')"
```
