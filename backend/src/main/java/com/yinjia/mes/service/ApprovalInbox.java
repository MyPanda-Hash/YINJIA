package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;

import java.sql.Timestamp;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;

/** 门户与桌面共用的个人审批待办。只决定提醒谁，审批资格仍由原有审批服务判定。 */
final class ApprovalInbox {
    private final JdbcTemplate jdbc;
    private final PanelRegistry registry;
    private final Function<String, List<String>> notifyTargets;

    ApprovalInbox(JdbcTemplate jdbc, PanelRegistry registry, Function<String, List<String>> notifyTargets) {
        this.registry = registry;
        this.jdbc = jdbc;
        this.notifyTargets = notifyTargets;
    }

    record Task(String panel, String no, String kind, String label, String submitter, Timestamp at) {}
    record Doc(String panel, String no) {}

    /** 状态表可能仍为送审中，而源单已作废。只按注册表的实际头表、分组列核对，按面板批读。 */
    Set<Doc> activeDocs(List<Doc> candidates) {
        Map<String, Set<String>> byPanel = new HashMap<>();
        for (var d : candidates) {
            if (d.panel != null && d.no != null) byPanel.computeIfAbsent(d.panel, k -> new LinkedHashSet<>()).add(d.no);
        }
        Set<Doc> active = new LinkedHashSet<>();
        byPanel.forEach((code, numbers) -> {
            var def = registry.find(code);
            if (def == null || !def.isDoc()) return;
            String table = def.hasHeadTable() ? def.headTable() : def.lineTable();
            String col = "[" + def.groupCol().replace("]", "]]") + "]";
            String select = "SELECT DISTINCT " + col + " FROM [" + table.replace("]", "]]") + "]"
                    + " WHERE ISNULL(asp_cancel,'N')<>'Y' AND " + col + " IN (";
            List<String> keys = List.copyOf(numbers);
            for (int i = 0; i < keys.size(); i += 1000) {
                var page = keys.subList(i, Math.min(i + 1000, keys.size()));
                String sql = select + String.join(",", Collections.nCopies(page.size(), "?")) + ")";
                for (String no : jdbc.queryForList(sql, String.class, page.toArray())) active.add(new Doc(code, no));
            }
        });
        return active;
    }

    /** 同批只查一次启用人员和待处理面板的角色，避免每单各查一次。 */
    private Map<String, Group> groups(Set<String> panels) {
        Map<String, Group> groups = new HashMap<>();
        if (panels.isEmpty()) return groups;
        Set<String> admins = new LinkedHashSet<>();
        for (var panel : panels) groups.put(panel, new Group(panel, admins, notifyTargets.apply(panel)));
        String placeholders = String.join(",", Collections.nCopies(panels.size(), "?"));
        var people = jdbc.queryForList("SELECT u.username, u.is_admin, rp.panel_code, rp.perms, rp.can_approve"
                + " FROM yj_user u LEFT JOIN yj_role_panel rp ON rp.role_id=u.role_id"
                + " AND rp.panel_code IN (" + placeholders + ")"
                + " WHERE ISNULL(u.enabled,1)=1 AND ISNULL(u.asp_cancel,'N')<>'Y'"
                + " AND (u.is_admin='Y' OR rp.panel_code IS NOT NULL)", panels.toArray());
        for (var person : people) {
            String name = (String) person.get("username");
            if ("Y".equals(person.get("is_admin"))) {
                admins.add(name);
                continue;
            }
            Group group = groups.get(person.get("panel_code"));
            if (group != null) group.add(name, (String) person.get("perms"), "Y".equals(person.get("can_approve")));
        }
        return groups;
    }

    // 产品负责人存姓名。只认本单唯一启用账号，空白、重名和停用均不猜人。
    private static final String PRODUCT_OWNER = """
            SELECT CASE WHEN COUNT(*)=1 THEN MAX(u.username) END
              FROM rd_prod_info_head h JOIN yj_user u ON u.real_name=NULLIF(LTRIM(RTRIM(h.责任人)),N'')
             WHERE h.单据编号=%s AND ISNULL(h.asp_cancel,'N')<>'Y'
               AND ISNULL(u.enabled,1)=1 AND ISNULL(u.asp_cancel,'N')<>'Y'
            """;

    List<String> recipients(String panel, String no, String submitter, boolean approval) {
        Group group = groups(Set.of(panel)).get(panel);
        String owner = "RD_PROD_INFO".equals(panel) && group.configured.isEmpty()
                ? jdbc.queryForObject(PRODUCT_OWNER.formatted("?"), String.class, no) : null;
        return group.reviewers(submitter, approval, owner);
    }

    List<Task> tasks(String user) {
        if (user == null || user.isBlank()) return List.of();
        try (var trace = new PortalReadTrace("approvalTasks", "candidates")) {
            return tasks(user, trace);
        }
    }

    private List<Task> tasks(String user, PortalReadTrace trace) {
        var rows = jdbc.queryForList("""
                SELECT panel_code, doc_no, pending, pending_by, pending_at, approve_node, l2_approver,
                       modify_state, modify_req_by, modify_req_at, deleting, delete_req_by, delete_req_at,
                       canceled, stopped, erp_close_state, update_at,
                       CASE WHEN s.panel_code='RD_PROD_INFO' THEN (%s) END AS product_owner,
                       (SELECT RTRIM(t.state) FROM yj_plan_term t WHERE s.panel_code='RD_PLAN'
                          AND t.panel_code=s.panel_code AND t.doc_no=s.doc_no) AS term_state,
                       CASE WHEN s.panel_code='RD_CHANGE' AND EXISTS (SELECT 1 FROM yj_form_approval a
                          WHERE a.panel_code=s.panel_code AND a.form_no=s.doc_no
                            AND a.action='SIGNOFF' AND a.result='PENDING') THEN 'Y' END AS signoff_pending
                  FROM yj_doc_status s
                 WHERE (pending='Y' OR modify_state='R' OR deleting='Y')
                   AND ISNULL(canceled,'N')<>'Y' AND ISNULL(stopped,'N')<>'Y'
                 ORDER BY update_at DESC, id DESC
                """.formatted(PRODUCT_OWNER.formatted("s.doc_no")));
        trace.next("roles");
        Set<String> panels = new LinkedHashSet<>();
        for (var row : rows) panels.add((String) row.get("panel_code"));
        var groups = groups(panels);
        trace.next("recipients");
        List<Task> result = new ArrayList<>();
        for (var row : rows) {
            Task task = groups.get(row.get("panel_code")).task(user, row);
            if (task != null) result.add(task);
        }
        trace.next("sourceDocs");
        var active = activeDocs(result.stream().map(t -> new Doc(t.panel, t.no)).toList());
        result.removeIf(t -> !active.contains(new Doc(t.panel, t.no)));
        return result;
    }

    static final class Group {
        private final String panel;
        private final Set<String> admins;
        private final List<String> configured;
        private final Set<String> visible = new LinkedHashSet<>();
        private final Set<String> reviewers = new LinkedHashSet<>();
        private final Set<String> self = new LinkedHashSet<>();
        private final Set<String> approvedRoles = new LinkedHashSet<>();

        Group(String panel, Set<String> admins, List<String> configured) {
            this.panel = panel;
            this.admins = admins;
            this.configured = configured;
        }

        void add(String user, String perms, boolean canApprove) {
            if (canApprove) approvedRoles.add(user);
            if (!AuthService.hasPermWord(perms, "view")) return;
            visible.add(user);
            if (!canApprove || !AuthService.hasPermWord(perms, "audit")) return;
            reviewers.add(user);
            if (AuthService.hasPermWord(perms, "selfaudit")) self.add(user);
        }

        private static boolean has(Iterable<String> users, String user) {
            for (String name : users) if (AccountIdentity.same(name, user)) return true;
            return false;
        }

        private boolean mayReviewOwn(String user) {
            return self.contains(user) || (approvedRoles.size() == 1 && !ButtonService.ADMIN_L2_PANELS.contains(panel)
                    && !"RD_PROD_INFO".equals(panel) && !"RD_SAMPLE_EXT".equals(panel));
        }

        /** 明确配置优先，产品信息表可由本单负责人接收。未点名不群发、不转管理员。 */
        List<String> reviewers(String submitter, boolean approval, String owner) {
            List<String> targets = configured;
            if (targets.isEmpty()) {
                if (!"RD_PROD_INFO".equals(panel) || owner == null || owner.isBlank()) return List.of();
                targets = List.of(owner);
            }
            List<String> out = new ArrayList<>();
            for (String user : reviewers) {
                if (!has(targets, user)) continue;
                if (AccountIdentity.same(user, submitter) && (!approval || !mayReviewOwn(user))) continue;
                out.add(user);
            }
            for (String admin : admins) {
                if (has(targets, admin) && (!AccountIdentity.same(admin, submitter) || approval)) out.add(admin);
            }
            return out;
        }

        Task task(String user, Map<String, Object> row) {
            String state = QueryService.docStatus(panel, row);
            String kind, label, by, at;
            switch (state) {
                case "修改申请中" -> {
                    kind = "modify"; label = "修改申请中"; by = "modify_req_by"; at = "modify_req_at";
                }
                case "删除申请中" -> {
                    kind = "delete"; label = "删除申请中"; by = "delete_req_by"; at = "delete_req_at";
                }
                case "审批中", "待二级审批", "待批准" -> {
                    kind = "pending"; label = "审批中".equals(state) ? "待审批" : state;
                    by = "pending_by"; at = "pending_at";
                }
                default -> { return null; }
            }
            String submitter = (String) row.get(by);
            if ("pending".equals(kind) && PendingApproval.nodeOf(row) == 2) {
                if (ButtonService.ADMIN_L2_PANELS.contains(panel) || "RD_CHANGE".equals(panel)) {
                    if (!has(admins, user)) return null;
                } else {
                    if (!AccountIdentity.same((String) row.get("l2_approver"), user)
                            || !(has(visible, user) || has(admins, user))) return null;
                }
            } else if (!has(reviewers(submitter, "pending".equals(kind), (String) row.get("product_owner")), user)) return null;
            return new Task(panel, (String) row.get("doc_no"), kind, label, submitter,
                    (Timestamp) row.get(row.get(at) == null ? "update_at" : at));
        }
    }
}
