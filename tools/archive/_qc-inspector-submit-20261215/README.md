# 检验报告「检验人」按提交审批人回填 — 现场取证(2026-12-15)

目标：验证两件事（测试库 `HSDZ_MES_TEST`，ego-browser，`http://127.0.0.1:8090`）：

1. 新建检验报告（`QC_INSP_REC`）时「检验人」**默认留空** → `round-02.png`（新增 `JYSJ-2026-12-0005`，表尾检验人为空格）。
2. 提交审批后「检验人」= **提交人姓名** → `round-03-before.png`（`JYSJ-2026-11-0007` 提交前检验人=冯敏）→ `round-03-prompt.png` → `round-03-after.png`（提交后检验人=系统管理员，状态=审批中）。

## 测试记录

- 登录：`admin` / 测试库 `YINJIA-MES·测试库`。
- 新增记录：`JYSJ-2026-12-0005`（`round-02`），验证完已删除（head/status 各 1 行 → 0）。
- 提交审批用的是测试库已有完整草稿 `JYSJ-2026-11-0007`（检验人原为冯敏）。提交产生：
  - `yj_form_approval` 1 行 SUBMIT（id 7874）；`yj_message` 1 行给 `fm`（id 3493）；
  - `yj_doc_status` 改为 pending，单据头检验人改为系统管理员。
- **验证完已全部复原/清理**：检验人恢复 `冯敏`、`asp_user2/asp_time2` 恢复 NULL、状态行恢复 `pending=N, pending_by=NULL, pending_at=NULL, update_at=2026-11-11 16:12:11.107, approve_node=NULL, l2_approver=NULL`；删除上述 approval/message 行；删除新增 `JYSJ-2026-12-0005`。
- 复核：`verifyRec 检验人=冯敏 asp_user2=null asp_time2=null`；`verifyStatus pending=N by=null at=null ...`；`verifyApprovalNewRows=0`、`verifyMessageNewRows=0`。

## 复跑注意

`round-03.mjs` 会真的提交 `JYSJ-2026-11-0007`（测试库），复跑前确认愿意改这张测试单；跑完请执行同款清理，或改指向其它测试草稿。
