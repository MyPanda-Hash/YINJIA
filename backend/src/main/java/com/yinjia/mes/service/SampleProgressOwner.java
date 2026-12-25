package com.yinjia.mes.service;

import java.sql.ResultSet;
import java.sql.SQLException;

/** 仅对当前面板可见的单据判断进度编辑权。无修改权限时按创建、提交账号判断。 */
record SampleProgressOwner(String account, boolean canModify) {
    // 首审、二审、修改申请不改变提交人。撤回、驳回、弃审使本轮失效，不能向前找更早的提交。
    static final String TRAIL = """
            OUTER APPLY (
                SELECT TOP (1) a.action, a.result, a.operator
                FROM yj_form_approval a
                WHERE a.panel_code = ? AND a.form_no = h.[单据编号]
                  AND a.action IN ('SUBMIT','WITHDRAW','REJECT','UNAUDIT')
                ORDER BY a.id DESC
            ) last_event
            """;
    static final String COLUMNS = """
            h.asp_user1, last_event.action AS owner_action, last_event.result AS owner_result,
            last_event.operator AS owner_operator, s.pending_by, s.pending_at,
            s.pending AS owner_pending, s.archived AS raw_archive, s.shr, s.modify_state,
            s.deleting, s.stopped, s.effective, s.erp_close_state
            """;

    boolean canEdit(ResultSet rs, String status) throws SQLException {
        // 作废和已删除的单头由 SQL 排除。删除申请中的单据仍展示，禁止动进度。
        String erp = rs.getString("erp_close_state");
        if ("Y".equals(rs.getString("deleting")) || "D".equals(erp) || "Z".equals(erp)) return false;
        return canEdit(rs.getString("asp_user1"), "草稿".equals(status), rs.getString("owner_action"),
                rs.getString("owner_result"), rs.getString("owner_operator"),
                rs.getString("pending_by"), rs.getObject("pending_at") != null);
    }

    boolean canEdit(String creator, boolean draft, String action, String result, String operator,
                    String pendingBy, boolean hasSubmittedAt) {
        if (account == null || account.isBlank()) return false;
        if (canModify) return true;
        if ("SUBMIT".equals(action))
            return "PENDING".equals(result) && account.equals(clean(operator));
        // 历史留痕缺失时仅认带提交时间的状态账号；驳回可能残留 pending_by。
        if (action == null && (hasSubmittedAt || !clean(pendingBy).isEmpty()))
            return !draft && hasSubmittedAt && account.equals(clean(pendingBy));
        return draft && account.equals(clean(creator));
    }

    private static String clean(String value) {
        return value == null ? "" : value.trim();
    }
}
