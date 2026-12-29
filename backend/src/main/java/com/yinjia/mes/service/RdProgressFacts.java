package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;

import java.time.format.DateTimeFormatter;
import java.util.*;

/** 一次进度查询内共享的事实，绝不作为审批操作的依据。 */
final class RdProgressFacts {
    private static final String PANELS = "('RD_PROD_INFO','RD_SPEC_DOC','RD_MOLD_PROC','RD_ASM_PROC','RD_INSP_PLAN')";
    private static final DateTimeFormatter MINUTE = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm");
    private final ButtonService buttons;
    private final Map<String, String> users = new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
    private final Map<String, String> terms = new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
    private final Map<String, Map<String, Object>> states = new HashMap<>();
    private final Map<String, Trail> trails = new HashMap<>();

    private record Event(String action, String op, java.sql.Timestamp at) {}

    private static final class Trail {
        java.sql.Timestamp lastAt;
        java.sql.Timestamp actorAt;
        String actor;
        boolean unaudit;
        Event submission;
        Event approval;
    }

    RdProgressFacts(JdbcTemplate jdbc, ButtonService buttons) {
        this.buttons = buttons;
        for (var user : jdbc.queryForList("SELECT username, real_name FROM yj_user WHERE username IS NOT NULL"))
            users.put(text(user.get("username")), text(user.get("real_name")));
        for (var term : jdbc.queryForList("SELECT doc_no, state FROM yj_plan_term WHERE panel_code='RD_PLAN'"))
            terms.put(text(term.get("doc_no")), text(term.get("state")));
        for (var r : jdbc.queryForList("""
                SELECT panel_code, doc_no, shr, pending_by, modify_appr_by, shsj, pending_at, archived_at,
                       update_at, pending, approve_node, canceled, stopped, deleting, modify_state,
                       effective, archived, erp_close_state
                FROM yj_doc_status WHERE panel_code='RD_PLAN' OR panel_code IN
                """ + PANELS)) {
            states.put(key(r.get("panel_code"), r.get("doc_no")), r);
        }
        // 提交/撤回和终审按 id，最后操作人和操作时间按时间。无操作人的留痕也计入最后时间和弃审。
        jdbc.query("SELECT panel_code, form_no, action, operator, create_time FROM yj_form_approval"
                + " WHERE panel_code IN " + PANELS + " ORDER BY id DESC", rs -> {
            var t = trails.computeIfAbsent(key(rs.getString(1), rs.getString(2)), k -> new Trail());
            String action = rs.getString(3);
            String op = text(rs.getString(4));
            var at = rs.getTimestamp(5);
            if ("UNAUDIT".equals(action)) t.unaudit = true;
            if (at != null && (t.lastAt == null || at.after(t.lastAt))) t.lastAt = at;
            if (op.isEmpty()) return;
            if (t.actor == null || at != null && (t.actorAt == null || at.after(t.actorAt))) {
                t.actor = op;
                t.actorAt = at;
            }
            if (t.submission == null && ("SUBMIT".equals(action) || "WITHDRAW".equals(action)))
                t.submission = new Event(action, op, at);
            if (t.approval == null && "APPROVE".equals(action)) t.approval = new Event(action, op, at);
        });
    }

    private static String text(Object value) { return Objects.toString(value, "").trim(); }

    private static String key(Object panel, Object no) {
        return (text(panel) + "|" + text(no)).toUpperCase(Locale.ROOT);
    }

    String displayName(String account) {
        if (account == null || account.isBlank()) return "";
        String name = users.get(account);
        return name == null || name.isBlank() ? account : name;
    }

    String status(String panel, String no) {
        var row = states.get(key(panel, no));
        String term = "RD_PLAN".equals(panel) && no != null ? terms.get(no) : null;
        return text(buttons.resolveDocStatus(panel, no, row, term).get("status"));
    }

    boolean hasUnaudit(String panel, String no) {
        Trail t = trails.get(key(panel, no));
        return t != null && t.unaudit;
    }

    private static String first(Object... values) {
        for (Object v : values) if (!text(v).isEmpty()) return text(v);
        return "";
    }

    private static String time(Object... values) {
        for (Object v : values) {
            if (v instanceof java.sql.Timestamp ts) return MINUTE.format(ts.toLocalDateTime());
            if (v instanceof java.time.LocalDateTime dt) return MINUTE.format(dt);
        }
        return "";
    }

    Map<String, Object> approvalInfoOf(String panel, String no, Map<String, Object> head) {
        String key = key(panel, no);
        var r = states.getOrDefault(key, Map.of());
        var t = trails.getOrDefault(key, new Trail());
        var submit = t.submission != null && "SUBMIT".equals(t.submission.action()) ? t.submission : null;
        String approver = text(r.get("shr"));
        boolean fallback = approver.isEmpty() && t.approval != null;
        var info = new LinkedHashMap<String, Object>();
        info.put("at", time(t.lastAt, r.get("shsj"), r.get("archived_at"), r.get("update_at")));
        info.put("actor", displayName(first(t.actor, r.get("shr"), r.get("pending_by"),
                r.get("modify_appr_by"), head.get("asp_user2"), head.get("asp_user1"))));
        info.put("submitBy", displayName(submit == null ? text(r.get("pending_by")) : submit.op()));
        info.put("submitAt", time(submit == null ? null : submit.at(), r.get("pending_at")));
        info.put("approveBy", displayName(fallback ? t.approval.op() : approver));
        info.put("approveAt", time(fallback ? t.approval.at() : r.get("shsj")));
        info.put("pending", "Y".equalsIgnoreCase(text(r.get("pending"))));
        return info;
    }
}
