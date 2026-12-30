package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;

import java.sql.Timestamp;
import java.util.Map;

/** 在途审批。通过、驳回、撤回在 callButton 的同一事务内先锁状态行，再读留痕。 */
record PendingApproval(String panel, String no, String submitter, int node) {
    static final String CHANGED = "单据状态已变化，请刷新后重试";
    static final String NOT_FIRST = "仅首审通过前的审批中单据可撤回";

    // 页面上的「提交时间」有的只到分钟，必须保留数据库精度，一级通过也要使旧页面失效。
    static String version(Map<String, Object> row) {
        if (!(row.get("pending_at") instanceof Timestamp at) || !"Y".equals(row.get("pending"))) return "";
        return at.toLocalDateTime() + "/" + nodeOf(row);
    }

    static int nodeOf(Map<String, Object> row) {
        return row.get("approve_node") instanceof Number n && n.intValue() == 2 ? 2 : 1;
    }

    static PendingApproval lock(JdbcTemplate jdbc, String panel, String no, Map<String, Object> form) {
        var rows = jdbc.queryForList("SELECT pending, pending_by, pending_at, approve_node"
                + " FROM yj_doc_status WITH (UPDLOCK, HOLDLOCK) WHERE panel_code = ? AND doc_no = ?", panel, no);
        Map<String, Object> row = rows.isEmpty() ? Map.of() : rows.get(0);
        // 兼容尚未携带版本的客户端，权限、节点和末条提交记录仍由服务器独立核验。
        if (form.containsKey("审批版本") && !version(row).equals(form.get("审批版本")))
            throw new IllegalStateException(CHANGED);
        return new PendingApproval(panel, no, row.get("pending_by") == null ? "" : row.get("pending_by").toString(),
                "Y".equals(row.get("pending")) ? nodeOf(row) : 1);
    }

    void requireOwner(String actor) {
        if (submitter.isBlank() || !AccountIdentity.same(submitter, actor))
            throw new AccessDeniedException("仅本次提交人可以撤回审批");
    }

    /** 等待状态行锁期间可能已撤权或换了二审人。锁后重新走原按钮权限，保留点名二审例外。 */
    void checkActor(JdbcTemplate jdbc, PanelPermissionService permissions, String actor, String action,
                    Map<String, Object> form) {
        Integer active = jdbc.queryForObject("SELECT COUNT(*) FROM yj_user WHERE username=?"
                + " AND ISNULL(enabled,1)=1 AND ISNULL(asp_cancel,'N')<>'Y'", Integer.class, actor);
        if (active == null || active != 1) throw new AccessDeniedException("账号不存在或已停用");
        if (node == 2 && permissions.isL2ApproverOf(panel, panel, action, form)) return;
        permissions.requireButton(panel, action);
    }

    /** 首审通过、驳回、撤回都必须紧跟有效提交。撤回另核对本轮提交账号和节点，管理员也不代撤。 */
    void requireSubmission(JdbcTemplate jdbc, boolean withdrawing) {
        // 删除申请撤回或被驳回只清除 deleting，原审批仍在途。仅跳过这两种留痕，
        // 不能直接找最近一次 SUBMIT，否则会越过整单撤回、驳回或作废等终止记录。
        var rows = jdbc.queryForList("SELECT TOP 1 action, result, operator, node_no FROM yj_form_approval"
                + " WHERE panel_code = ? AND form_no = ?"
                + " AND (action IS NULL OR action NOT IN ('DELETE_WITHDRAW','DELETE_REJECT'))"
                + " ORDER BY id DESC", panel, no);
        Map<String, Object> last = rows.isEmpty() ? Map.of() : rows.get(0);
        if (!"SUBMIT".equals(last.get("action")) || !"PENDING".equals(last.get("result"))
                || (withdrawing && (!AccountIdentity.same(submitter, (String) last.get("operator"))
                    || (last.get("node_no") instanceof Number n && n.intValue() > 1)))) {
            throw new IllegalStateException(withdrawing ? "本次提交记录异常，无法撤回审批" : "单据尚未提交审批，不能审批通过或驳回");
        }
    }

    void withdraw(JdbcTemplate jdbc) {
        requireSubmission(jdbc, true);
        // 自动送审的老单节点可为空。保留 saved 和 modify_state，修改中再送审应回到原修改态。
        int count = jdbc.update("UPDATE yj_doc_status SET pending = 'N', pending_by = NULL, pending_at = NULL,"
                + " approve_node = NULL, l2_approver = NULL, update_at = GETDATE()"
                + " WHERE panel_code = ? AND doc_no = ? AND pending = 'Y' AND pending_by = ?"
                + " AND ISNULL(approve_node,1) IN (0,1)", panel, no, submitter);
        if (count != 1) throw new IllegalStateException(CHANGED);
    }
}
