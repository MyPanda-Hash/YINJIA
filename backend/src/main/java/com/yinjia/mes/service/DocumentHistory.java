package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;

import java.sql.Timestamp;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** 只读展示历史。流程判断继续使用原始审批表，失败尝试不参与单据状态推导。 */
final class DocumentHistory {
    private final NamedParameterJdbcTemplate db;
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");

    DocumentHistory(JdbcTemplate jdbc) {
        db = new NamedParameterJdbcTemplate(jdbc);
    }

    // 早期写在审批表的普通操作。审批页排除和修改页补录共用一份清单。
    static final Map<String, String> OPERATIONS = Map.ofEntries(
            Map.entry("DELETE_WITHDRAW", "撤回删除申请"), Map.entry("MODIFY_WITHDRAW", "撤回修改申请"),
            Map.entry("MODIFY_REQ", "申请修改"), Map.entry("MODIFY_DIRECT", "修改单据"),
            Map.entry("MODIFY_SAVE", "保存修改"), Map.entry("TERM_REQUEST", "申请终止"),
            Map.entry("TERM_WITHDRAW", "撤回终止申请"), Map.entry("STOP", "中止"),
            Map.entry("UNSTOP", "取消中止"), Map.entry("GRADE", "项目定级"),
            Map.entry("GRADE_DISPATCH", "定级分发"), Map.entry("OWNER_ACK", "责任人确认收到"),
            Map.entry("OWNER", "确认责任人"), Map.entry("LIAISON", "分发对接人"),
            Map.entry("TEST_OWNER", "分发测试负责人"), Map.entry("AUTO_PLAN", "生成实施计划"),
            Map.entry("EFFECT", "生成下一版草稿"), Map.entry("L1_BACKFILL", "一级审批回填"),
            Map.entry("L2_BACKFILL", "二级审批回填"));

    /** 保留审批页原契约（时间升序，同一时刻按来源和 id 定序）。旧流程留痕丢失时用成功操作补显示。 */
    List<Map<String, Object>> approvals(String panel, String name, String no) {
        List<String> scope = ProductBomApprovalService.PANEL.equals(panel)
                ? List.of(panel, ProductBomApprovalService.TRAIL) : List.of(panel);
        var rows = db.query("""
                SELECT e.*, COALESCE(NULLIF(e.real_name,N''),u.real_name,N'') AS operator_name
                FROM (
                    SELECT a.id, 0 AS src, a.action, a.result, a.node_no, a.operator,
                           NULL AS real_name, a.opinion, a.self_audit, a.create_time
                    FROM yj_form_approval a
                    WHERE a.panel_code IN (:scope) AND a.form_no=:no AND a.action NOT IN (:operations)
                    UNION ALL
                    SELECT id, 1, action_name, ISNULL(action_result,'SUCCESS'), NULL, user_name, real_name,
                           failure_reason, NULL, created_at
                    FROM yj_usage_log
                    WHERE (panel_code=:panel OR (panel_code IS NULL AND panel_name IN (:name,:panel)))
                      AND doc_no=:no AND event_type='action' AND action_name IN (:approvals)
                ) e LEFT JOIN yj_user u ON u.username=e.operator
                ORDER BY e.create_time, e.src, e.id
                """, Map.of("scope", scope, "panel", panel, "name", name, "no", no, "operations", OPERATIONS.keySet(),
                "approvals", PanelOperationLog.APPROVAL_ACTIONS), (rs, i) -> {
            String action = rs.getString("action");
            boolean section = action.startsWith("BOM_");
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("action", "SIGNOFF_HISTORY".equals(action) ? "SIGNOFF" : action);
            m.put("result", rs.getString("result"));
            m.put("operator", rs.getString("operator"));
            m.put("operatorName", rs.getString("operator_name"));
            m.put("opinion", section ? "" : rs.getString("opinion"));
            m.put("selfAudit", "Y".equals(rs.getString("self_audit")));
            m.put("nodeNo", section ? null : rs.getObject("node_no"));
            Timestamp at = rs.getTimestamp("create_time");
            m.put("createTime", time(at));
            return new ApprovalRow(rs.getInt("src") == 1, at, m);
        });
        // 逐条一对一匹配，避免同一人短时间内连续操作时误吞一批成功记录。失败不参与合并。
        var merged = new ArrayList<Map<String, Object>>();
        boolean[] covered = new boolean[rows.size()];
        for (var trail : rows) {
            if (trail.usage() || trail.at() == null) continue;
            int nearest = -1;
            long distance = Long.MAX_VALUE;
            for (int i = 0; i < rows.size(); i++) {
                var event = rows.get(i);
                if (covered[i] || !event.usage() || event.at() == null) continue;
                long ms = event.at().getTime() - trail.at().getTime();
                if (ms >= -1000 && ms <= 30000 && Math.abs(ms) < distance && trail.matches(event)) {
                    nearest = i;
                    distance = Math.abs(ms);
                }
            }
            if (nearest >= 0) covered[nearest] = true;
        }
        for (int i = 0; i < rows.size(); i++) if (!covered[i]) merged.add(rows.get(i).values());
        return merged;
    }

    private record ApprovalRow(boolean usage, Timestamp at, Map<String, Object> values) {
        boolean matches(ApprovalRow event) {
            if (!"SUCCESS".equals(event.values.get("result"))
                    || !AccountIdentity.same((String) values.get("operator"), (String) event.values.get("operator"))) {
                return false;
            }
            String action = (String) event.values.get("action");
            return switch ((String) values.get("action")) {
                case "SUBMIT" -> action.equals("提交审批");
                case "APPROVE", "APPROVE_L1" -> action.equals("审批通过");
                case "REJECT" -> action.equals("审批驳回");
                case "WITHDRAW" -> action.equals("撤回审批");
                case "AUDIT" -> action.equals("审核") || action.equals("跳检审核");
                case "UNAUDIT" -> action.equals("弃审");
                case "DELETE_APPROVE" -> action.equals("删除审批通过");
                case "DELETE_REJECT" -> action.equals("删除审批驳回");
                case "MODIFY_APPROVE" -> action.equals("修改审批通过");
                case "MODIFY_REJECT" -> action.equals("修改审批驳回");
                case "TERM_L1_APPROVE", "TERM_L2_APPROVE" -> action.equals("终止审批通过");
                case "TERM_L1_REJECT", "TERM_L2_REJECT" -> action.equals("终止审批驳回");
                case "SIGNOFF_SUBMIT" -> action.equals("提交会签");
                case "SIGNOFF" -> "APPROVED".equals(values.get("result")) && action.equals("会签通过");
                case "SIGNOFF_REJECT" -> action.equals("会签驳回");
                case "SIGNOFF_WITHDRAW" -> action.equals("撤回会签");
                case "BOM_APPROVE" -> action.equals("规格与BOM审批");
                case "BOM_REVOKE" -> action.equals("规格与BOM弃审");
                default -> false;
            };
        }
    }

    record Page(int number, int size) {
        static Page from(Map<String, Object> options) {
            if (options == null) return new Page(1, 10);
            return new Page(positive(options.get("pageNo"), 1), Math.min(100, positive(options.get("pageSize"), 10)));
        }

        private static int positive(Object value, int fallback) {
            try {
                int n = Integer.parseInt(String.valueOf(value));
                return n > 0 ? n : fallback;
            } catch (NumberFormatException e) {
                return fallback;
            }
        }

        long offset() { return (long) (number - 1) * size; }
    }

    // 旧版删除申请只写「删除」使用记录，取状态表中最近一次确切的发起人和时间。
    // 普通操作的旧流程留痕与使用记录各写一份，成功时保留带备注的流程行，失败始终逐条显示。
    private static final String DOCUMENT_EVENTS = """
            trail AS (
                SELECT a.id, 'T' AS src, a.create_time AS happened, a.operator AS actor,
                       CASE a.action %s END AS label, a.opinion AS note
                FROM yj_form_approval a
                WHERE a.panel_code=:panel AND a.form_no=:no AND a.action IN (:operations)
                UNION ALL
                SELECT 0, 'R', delete_req_at, delete_req_by, N'申请删除', NULL
                FROM yj_doc_status WHERE panel_code=:panel AND doc_no=:no
                  AND delete_req_at IS NOT NULL AND delete_req_by IS NOT NULL
            ),
            matched AS (
                SELECT t.*, candidate.usage_id, candidate.full_name
                FROM trail t OUTER APPLY (
                    SELECT TOP 1 l.id AS usage_id, l.full_name FROM usage_events l
                    WHERE l.outcome='SUCCESS' AND t.actor=l.actor
                      AND (t.label=l.label OR (t.src='R' AND l.label IN (N'删除',N'删除单据')))
                      AND l.happened BETWEEN DATEADD(second,-1,t.happened) AND DATEADD(second,30,t.happened)
                    ORDER BY ABS(DATEDIFF(millisecond,l.happened,t.happened)), l.id DESC
                ) candidate
            ),
            events AS (
                SELECT id, src, happened, actor, label, note, 'SUCCESS' AS outcome, full_name FROM matched
                UNION ALL
                SELECT id,'D',COALESCE(rearchive_at,approve_at,apply_at),apply_by,NULL,NULL,NULL,NULL
                FROM yj_doc_modify_log WHERE panel_code=:panel AND doc_no=:no
                UNION ALL
                SELECT * FROM usage_events l
                WHERE NOT EXISTS (SELECT 1 FROM matched m WHERE m.usage_id=l.id)
            )
            """;

    private static final String ARCHIVE_EVENTS = """
            events AS (
                SELECT * FROM usage_events
                UNION ALL
                SELECT id,'D',saved_at,user_name,NULL,NULL,NULL,NULL
                FROM yj_archive_change_log WHERE panel_code=:panel
            )
            """;

    private static final String USAGE = """
            WITH usage_events AS (
                SELECT id, 'U' AS src, created_at AS happened, user_name AS actor,
                       CASE WHEN action_name=N'提交' THEN N'保存' ELSE action_name END AS label,
                       failure_reason AS note, ISNULL(action_result,'SUCCESS') AS outcome, real_name AS full_name
                FROM yj_usage_log
                WHERE event_type='action'
                  AND (panel_code=:panel OR (panel_code IS NULL AND panel_name IN (:name,:panel)))
                  AND action_name NOT IN (:approvals) AND action_name NOT IN (:views)
            """;

    // 只取当页的快照大字段。单次查询即使页码越界也能返回总数。
    private static final String PAGED = """
            , numbered AS (
                SELECT *, ROW_NUMBER() OVER (ORDER BY happened DESC,src DESC,id DESC) AS rn FROM events
            )
            SELECT totals.n, p.*, COALESCE(NULLIF(p.full_name,N''),u.real_name,N'') AS actor_name,
                   d.changes, d.change_meta, %s
            FROM (SELECT COUNT_BIG(*) AS n FROM events) totals
            LEFT JOIN numbered p ON p.rn > :offset AND p.rn <= :last
            LEFT JOIN yj_user u ON u.username=p.actor
            %s
            ORDER BY p.rn
            """;

    Map<String, Object> modifications(PanelRegistry.PanelDef def, String no, Map<String, Object> options) {
        Page page = Page.from(options);
        Map<String, Object> args = new HashMap<>();
        args.put("panel", def.code());
        args.put("name", def.name());
        args.put("no", no);
        args.put("offset", page.offset());
        args.put("last", page.offset() + page.size());
        args.put("approvals", PanelOperationLog.APPROVAL_ACTIONS);
        args.put("views", PanelOperationLog.VIEW_ONLY_ACTIONS);
        String sql;
        if (def.isDoc()) {
            args.put("operations", OPERATIONS.keySet());
            StringBuilder labels = new StringBuilder();
            OPERATIONS.forEach((code, label) -> {
                labels.append(" WHEN :code").append(code).append(" THEN :label").append(code);
                args.put("code" + code, code);
                args.put("label" + code, label);
            });
            sql = USAGE + " AND doc_no=:no )," + DOCUMENT_EVENTS.formatted(labels) + PAGED.formatted("""
                    d.apply_at,d.approve_by,d.approve_at,d.rearchive_by,d.rearchive_at,d.modify_reason,
                    reviewer.real_name AS reviewer_name,editor.real_name AS editor_name
                    """, """
                    LEFT JOIN yj_doc_modify_log d ON p.src='D' AND d.id=p.id
                    LEFT JOIN yj_user reviewer ON reviewer.username=d.approve_by
                    LEFT JOIN yj_user editor ON editor.username=d.rearchive_by
                    """);
        } else {
            sql = USAGE + " )," + ARCHIVE_EVENTS + PAGED.formatted("d.saved_at AS apply_at",
                    "LEFT JOIN yj_archive_change_log d ON p.src='D' AND d.id=p.id");
        }
        List<Map<String, Object>> rows = db.queryForList(sql, args);
        List<Map<String, Object>> records = new ArrayList<>();
        for (var row : rows) {
            if (row.get("rn") != null) records.add(display(row));
        }
        return Map.of("编号", no, "records", records, "pageNo", page.number(), "pageSize", page.size(),
                "total", rows.isEmpty() ? 0 : rows.getFirst().get("n"));
    }

    static Map<String, Object> display(Map<String, Object> row) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("createTime", time(row.get("happened")));
        if (!"D".equals(row.get("src"))) {
            out.put("action", row.get("label"));
            out.put("operator", row.get("actor"));
            out.put("operatorName", row.get("actor_name"));
            out.put("result", row.get("outcome"));
            out.put("opinion", row.get("note"));
            return out;
        }
        out.put("applyBy", row.get("actor"));
        out.put("applyByName", row.get("actor_name"));
        out.put("applyAt", time(row.get("apply_at")));
        out.put("approveBy", row.get("approve_by"));
        out.put("approveByName", row.get("reviewer_name"));
        out.put("approveAt", time(row.get("approve_at")));
        out.put("rearchiveBy", row.get("rearchive_by"));
        out.put("rearchiveByName", row.get("editor_name"));
        out.put("rearchiveAt", time(row.get("rearchive_at")));
        out.put("reason", row.get("modify_reason") == null ? "" : row.get("modify_reason"));
        out.put("changes", row.get("changes"));
        out.put("changeMeta", row.get("change_meta"));
        return out;
    }

    private static String time(Object value) {
        if (value instanceof Timestamp ts) return TIME.format(ts.toLocalDateTime());
        return value == null ? "" : String.valueOf(value);
    }
}
