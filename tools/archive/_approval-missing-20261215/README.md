# 2026-12-15 · 审批情况空白 + 点「审批通过」报「单据尚未提交审批」

> 报障截图：来料检验单 `IJ-2026-12-0028` 下的检验数据记录「检验数据记录」右栏显示「审批中」，
> 左侧明细是 `JYSJ-2026-12-0048`（检验结论不合格），点「审批通过」弹
> `单据尚未提交审批，不能审批通过或驳回`；点「审批情况」弹窗是「暂无审批记录」。

## 一、结论（一句话）

**不是这一次审批权限或按钮的问题**：这两张检验数据记录是在
**2026-12-09 10:05 / 09:59（提交人 cyx）** 提交的，正好落在
`2026-12-08 21:03 ~ 2026-12-09 13:32` 这段「审批留痕表被整链重放删表、备份也找不回」的窗口内。
`yj_doc_status` 还在（所以界面仍显示「审批中」），但 `yj_form_approval` 一条留痕都没有
⇒ 审批情况为空；点审批按钮时 `requirePendingSubmission` 查不到最后一条 `SUBMIT/PENDING`
⇒ 报「尚未提交审批」。

详见 `tools/archive/_approval-trail-recover-20261209/README.md`（2026-12-09 事故原档）。

## 二、取证（生产 36.140.66.163:8090，2026-12-15 12:06 API 实测）

`/api/build`：`assets/index-DHEngyzb.js`、`staticBuiltAt=2026-12-14 22:00:49`。

| 面板 | 单号 | 单据状态 | 提交人 | 提交时间（= pending_at） | `yj_form_approval` 行数 |
|---|---|---|---|---|---|
| QC_INSP_REC | `JYSJ-2026-12-0048`（不合格） | 审批中 | cyx | 2026-12-09 09:59:53 | **0** |
| QC_INSP_REC | `JYSJ-2026-12-0049`（合格） | 审批中 | cyx | 2026-12-09 10:05:43 | **0** |
| RD_EQUIP_USE | `EU-2026-12-0002` | 审批中 | qinwenjing | 2026-12-09 11:23:52 | **0** |
| RD_EQUIP_USE | `EU-2026-11-0008` | 审批中 | qinwenjing | 2026-12-09 11:21:59 | **0** |

- 两张检验记录都源自来料检验单 `IJ-2026-12-0028`（端盖，来料日期 2026-12-08）；
  `0048` 与报障截图（外观 NG）逐格一致。
- 父单 `IJ-2026-12-0028`（`QC_INSP`）的审批留痕已有一条人工补录的 SUBMIT：
  `系统补录原提交记录，依据操作日志 248581`（2026-12-09 10:15:10），
  之后 12-14 admin 通过/弃审、12-15 09:56 fm 重新审核 → 已通过。**父单不在待审批里**，
  所以现场正好剩两张检验记录和两张设备使用记录卡住。
- 待办统计 `/api/dashboard/stats`：`approvePending=76`，取按 `pending_at` 倒序前 50 条
  逐单调 `getApprovalHistory`，**审批中且一条记录都没有的只有上面 4 张**；
  其余待审批单要么提交时间早于 12-02（留痕已从 12-09 备份回灌），
  要么已有留痕（如 `PI-2026-12-0027` 最后一条是 `APPROVE_L1/L1_PASSED`，属正常二级审批）。
- 报障截图里的检验人 `jxg` 与 2026-12-15「检验人=提交审批人」改动**无关**：
  它只影响提交时怎么写「检验人」，不会删审批留痕；该单提交于 12-09，早于这次改动。

## 三、根因（代码级）

`ButtonService.requirePendingSubmission`（审批通过/驳回前）：

```sql
SELECT TOP 1 action, result FROM yj_form_approval
 WHERE panel_code = ? AND form_no = ? ORDER BY id DESC
```

要求最后一条是 `SUBMIT/PENDING`。删表事故让这 4 张单的留痕是 0 行，
状态表却仍是 `pending='Y'`，于是：

- 列表/纸面：`QueryService` 从 `yj_doc_status.pending` 推导为「审批中」；
- 审批情况：`queryApprovalHistory` 查 `yj_form_approval` 为空 → 「暂无审批记录」；
- 审批通过/驳回：`requirePendingSubmission` 直接抛「单据尚未提交审批」。

## 四、修复

### 4.1 代码：遗留单据自愈（`ButtonService.java`）

- `approveApproval` / `rejectApproval` 入口调用 `ensureLostApprovalSubmitTrail`：
  **仅当该单一条审批留痕都没有**，且 `yj_doc_status` 为审批中、未作废、`pending_by` 与
  `pending_at` 齐全时，按原始提交人/原提交时间补一条
  `SUBMIT/PENDING(node=1, opinion=系统补录原提交记录（审批留痕缺失，按单据状态补齐）)`。
  已有任意一条留痕的单据一律不动。
- `queryApprovalHistory`（`/api/px/getApprovalHistory` 与「审批情况」按钮共用）在 0 行时，
  用同一份 `yj_doc_status` 数据返回一条只读的 SUBMIT 行，弹窗不再空白；
  真正点审批时会落库，之后显示的就是库里的实际行。
- 0 迁移、0 表结构改动；不改前端。

### 4.2 数据：可选的定向补录脚本

`tools/archive/_approval-missing-20261215/recover-pending-approval-20261215.sql`：

- 只补「`pending='Y'` 且 `pending_at` 落在 2026-12-08 21:03:23 ~ 2026-12-09 13:32:21、
  有 `pending_by`、`yj_form_approval` 0 行」的单据；已有留痕不动；幂等；带列/表存在守卫。
- 生产修复（WinRM 可用时）：
  `python deploy/winrm/run_migrations.py --no-register tools/archive/_approval-missing-20261215/recover-pending-approval-20261215.sql`
  （在服务器本机 sqlcmd 跑两账套，不写 `yj_schema_log`：它是历史数据补录，不是迁移链脚本）。
- 也可以不跑：代码自愈部署后，用户点一次「审批通过/驳回」就会自动补，打开「审批情况」也会看到补录行。

## 五、验证

| 项 | 结果 |
|---|---|
| `mvn -o -s tools/settings.xml -f backend/pom.xml -DskipTests compile` | exit 0 |
| 本地 8091（新代码）插入合成 `yj_doc_status`：`QC_INSP_REC/JYSJ-TEST-APPROVAL-20261215`，`pending='Y'`、`pending_by='cyx'`、`pending_at=2026-12-09 09:59:53`，无审批行 | `GET /api/px/getApprovalHistory` 返回一条只读 SUBMIT（操作人 cyx / 时间 2026-12-09 09:59:53） |
| 同上，`POST /api/px/callButton 审批驳回` | 200「草稿」；`getApprovalHistory` 变成 2 行：补录 `SUBMIT/PENDING` + 本次 `REJECT/REJECTED` |
| 清理 | 删除合成审批 2 行 + 状态 1 行（临时探针输出 `deleted approval=2 status=1`；探针文件已随归档清理） |
| 补录 SQL 本地实测 | 合成状态行插入后跑脚本 → 审批表 1 行 `SUBMIT/PENDING`（cyx / 2026-12-09 09:59:53）；重跑仍 1 行（幂等）；随后已清理 |

## 六、生产处置记录（2026-12-15 12:3x 已执行数据补录）

### 6.1 WinRM 502 的真因（本次实测）

本机环境里 `http_proxy`/`https_proxy` 指向 `127.0.0.1:7890`，pywinrm/requests 把
`http://36.140.66.163:5985/wsman` 也交给了本机代理 ⇒ 代理返回 **502**（不是服务器 WinRM 坏）。
清空 `HTTP_PROXY/HTTPS_PROXY/http_proxy/https_proxy`、设 `NO_PROXY='*'` 后
`deploy/winrm/server_ops.py status` 立即连上：

```
app.jar 420244D2C5A5910B182B4E1B86AB80A6A28CD47397C7867EDDDEEF735367D800 / 94.8MB
index chunk assets/index-DHEngyzb.js / built 2026-12-14 22:00:49
yj_schema_log 978 / panels 178 / fields 5880
```

### 6.2 执行的补录

```text
python deploy/winrm/run_migrations.py --no-register tools/archive/_approval-missing-20261215/recover-pending-approval-20261215.sql
    [HSDZ_MES]      recover-pending-approval-20261215.sql  OK   SUBMIT_ROWS_INSERTED=4
    [HSDZ_MES_TEST] recover-pending-approval-20261215.sql  OK   SUBMIT_ROWS_INSERTED=0
```

复核（服务器 sqlcmd）：`yj_form_approval` 共 7371 行；新增的 4 行均为 `SUBMIT/PENDING/node 1`：

| 面板 | 单号 | 操作人 | create_time |
|---|---|---|---|
| QC_INSP_REC | `JYSJ-2026-12-0049` | cyx | 2026-12-09 10:05:43 |
| QC_INSP_REC | `JYSJ-2026-12-0048` | cyx | 2026-12-09 09:59:53 |
| RD_EQUIP_USE | `EU-2026-12-0002` | qinwenjing | 2026-12-09 11:23:52 |
| RD_EQUIP_USE | `EU-2026-11-0008` | qinwenjing | 2026-12-09 11:21:59 |

接口复核（`/api/px/getApprovalHistory`，2026-12-15 12:3x）：4 张单都返回补录的
`SUBMIT/PENDING`，操作人显示为「陈艺心（cyx）」「秦文静（qinwenjing）」，时间回原提交时间。
审批情况弹窗不再是空表，`requirePendingSubmission` 现在能读到 `SUBMIT/PENDING`。

- 12:4x 再次直查（服务器 sqlcmd）：`pending='Y'` 且未作废共 **62** 张，
  **缺审批留痕的为 0**（`NOT EXISTS yj_form_approval`），没有其他同样的卡单。
- 未换 jar、未动前端、未改 schema/`yj_schema_log`（仍 978）；jar 仍是
  `2026-12-14 22:00:49` 的那版。本仓库的代码自愈修复已编译、本地验证通过，待下次发版生效。
- 该补录脚本是**历史数据修复**，未进 `tools/db-migrations.txt`，`--no-register` 不写台账；
  重跑幂等。
