package com.yinjia.mes.service;

import com.yinjia.mes.panel.PanelAliases;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowCallbackHandler;

import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.*;

/**
 * 研发单据预览。SQL 沿用单据列表的权限、过滤与排序，只读每单的归属人和状态判据。
 * 流式统计时复用 docStatus，仅保留本页单号，避免逐状态请求或装载全量明细。
 */
final class RdPreviewPage {
    private static final List<String> STATUS_COLUMNS = List.of("shr", "canceled", "stopped",
            "erp_close_state", "deleting", "modify_state", "pending", "approve_node", "effective", "archived");

    record Result(List<String> numbers, int total, String scope, Map<String, Integer> statusCounts,
                  Map<String, Integer> scopeCounts) {
        Map<String, Object> response(List<Map<String, Object>> rows) {
            return Map.of("list", rows, "totalSize", total, "scope", scope,
                    "statusCounts", statusCounts, "scopeCounts", scopeCounts);
        }
    }

    static Result query(JdbcTemplate jdbc, PanelRegistry.PanelDef def, Map<?, ?> request,
                        String login, String name, String table, String join, StringBuilder where,
                        List<Object> args, String orderBy, int pageNo, int pageSize, boolean countOnly) {
        if (pageNo < 1 || pageSize < 1 || pageSize > 200) throw new IllegalArgumentException("预览分页参数无效");
        String owner = text(request.get("ownerKey"));
        boolean initiator = owner.isEmpty() || "发起人".equals(owner);
        String group = "t.[" + def.groupCol() + "]";
        String ownerExpr = initiator ? submitter(def) : aggregate(column(def, owner));
        String initiatorFilter = "";
        if (request.get("fields") instanceof Map<?, ?> fields) {
            if (fields.size() > 30) throw new IllegalArgumentException("预览查询条件过多");
            for (var field : fields.entrySet()) {
                String key = text(field.getKey()), value = text(field.getValue());
                if (value.isEmpty()) continue;
                if (initiator && "发起人".equals(key)) {
                    initiatorFilter = value;
                    continue;
                }
                where.append(" AND ").append(column(def, key)).append(" LIKE ?");
                args.add("%" + value + "%");
            }
        }
        dateRange(def, request, where, args);
        where.append(" AND ").append(group).append(" IS NOT NULL");
        String persons = initiator
                ? "COALESCE(NULLIF(LTRIM(RTRIM(s.pending_by)),N''),p.person)" : "p.person";
        String sql = "SELECT p.num, " + persons + " AS ownerValue, s." + String.join(",s.", STATUS_COLUMNS)
                + extraStatus(def.code())
                + " FROM (SELECT " + group + " AS num, " + ownerExpr + " AS person,"
                + " ROW_NUMBER() OVER (ORDER BY " + orderBy + ") AS pos FROM " + table + " t " + join
                + where + " GROUP BY " + group + ") p"
                + " LEFT JOIN yj_doc_status s ON s.panel_code=? AND s.doc_no=CAST(p.num AS nvarchar(100))";
        args.add(PanelAliases.statusSource(def.code()));
        if (!initiatorFilter.isEmpty()) {
            sql += " LEFT JOIN yj_user u ON u.username=" + persons
                    + " WHERE COALESCE(NULLIF(u.real_name,N'')," + persons + ") LIKE ?";
            args.add("%" + initiatorFilter + "%");
        }
        var counts = new Counts(text(request.get("scope")), text(request.get("status")),
                identities(login, name), pageNo, pageSize, countOnly);
        boolean byCompletion = "RD_INSP_PLAN".equals(def.code()) && "completion".equals(request.get("statusGroup"));
        jdbc.query(sql + " ORDER BY p.pos", (RowCallbackHandler) rs -> {
            Map<String, Object> st = new HashMap<>();
            for (String key : STATUS_COLUMNS) st.put(key, rs.getObject(key));
            if ("RD_CHANGE".equals(def.code())) st.put("signoff_pending", rs.getString("signoff_pending"));
            if ("RD_PLAN".equals(def.code())) st.put("term_state", rs.getString("term_state"));
            String state = QueryService.docStatus(def.code(), st);
            counts.add(rs.getString("num"), rs.getString("ownerValue"), byCompletion ? completion(state) : state);
        }, args.toArray());
        return counts.result();
    }

    // 只对预览分组，表格仍显示真实审批状态。无效终态只能从「全部」查到。
    static String completion(String state) {
        return switch (state) {
            case "已审核", "已归档", "已生效", "已完成" -> "已完成";
            case "已作废", "已中止", "已终止", "金蝶已删除", "金蝶已作废" -> state;
            default -> "未完成";
        };
    }

    // 对齐 QueryService.loadStatus 补充的两个研发状态。缺少状态行时仍为草稿。
    private static String extraStatus(String code) {
        return switch (code) {
            case "RD_CHANGE" -> ", CASE WHEN EXISTS (SELECT 1 FROM yj_form_approval a"
                    + " WHERE a.panel_code='RD_CHANGE' AND a.form_no=s.doc_no AND a.action='SIGNOFF'"
                    + " AND a.result='PENDING') THEN 'Y' END AS signoff_pending";
            case "RD_PLAN" -> ", (SELECT RTRIM(state) FROM yj_plan_term"
                    + " WHERE panel_code='RD_PLAN' AND doc_no=s.doc_no) AS term_state";
            default -> "";
        };
    }

    private static String aggregate(String col) {
        return "MAX(NULLIF(LTRIM(RTRIM(CONVERT(nvarchar(4000)," + col + "))),N''))";
    }

    // 与 loadDocs 一致，pending_by 缺失时按制单人、申请人回退。
    private static String submitter(PanelRegistry.PanelDef def) {
        List<String> expressions = new ArrayList<>();
        for (String key : List.of("制单人", "申请人")) {
            if (header(def, key) != null) expressions.add(aggregate(column(def, key)));
        }
        return expressions.isEmpty() ? "CAST(NULL AS nvarchar(4000))"
                : "COALESCE(" + String.join(",", expressions) + ",NULL)";
    }

    private static PanelRegistry.FieldDef header(PanelRegistry.PanelDef def, String key) {
        return def.fields().stream().filter(f -> f.inPlace("header") && key.equals(f.label())).findFirst().orElse(null);
    }

    private static String column(PanelRegistry.PanelDef def, String key) {
        var f = header(def, key);
        if (f == null && ("单据编号".equals(key) || "编号".equals(key))) return "t.[" + def.groupCol() + "]";
        if (f == null) throw new IllegalArgumentException("预览查询字段不存在：" + key);
        return "t.[" + f.col().replace("]", "]]") + "]";
    }

    static void dateRange(PanelRegistry.PanelDef def, Map<?, ?> request, StringBuilder where, List<Object> args) {
        String from = text(request.get("dateFrom")), to = text(request.get("dateTo"));
        if (from.isEmpty() && to.isEmpty()) return;
        String field = text(request.get("dateField"));
        if (!Set.of("申请立项日期", "单据日期").contains(field)) throw new IllegalArgumentException("预览日期字段无效");
        // 现有账套的兼容级别支持 TRY_CAST；空串与无效旧值均不参与日期范围。
        String date = "TRY_CAST(NULLIF(LTRIM(RTRIM(CONVERT(nvarchar(40),"
                + column(def, field) + ",121))),N'') AS datetime2)";
        try {
            if (!from.isEmpty()) {
                where.append(" AND ").append(date).append(" >= ?");
                args.add(java.sql.Date.valueOf(LocalDate.parse(from)));
            }
            if (!to.isEmpty()) {
                where.append(" AND ").append(date).append(" < ?");
                args.add(java.sql.Date.valueOf(LocalDate.parse(to).plusDays(1)));
            }
        } catch (DateTimeParseException e) {
            throw new IllegalArgumentException("预览日期格式无效", e);
        }
    }

    private static String text(Object value) {
        return Objects.toString(value, "").trim();
    }

    static Set<String> identities(String login, String name) {
        String user = text(login), real = text(name);
        Set<String> keys = new HashSet<>();
        if (!user.isEmpty()) {
            keys.add(user);
            if (!real.isEmpty()) {
                keys.add(real);
                keys.add(user + "(" + real + ")");
                keys.add(real + "(" + user + ")");
            }
        }
        return keys;
    }

    static final class Counts {
        private final String scope, status;
        private final Set<String> identities;
        private final long offset;
        private final int limit;
        private final Bucket all = new Bucket(), mine = new Bucket();

        Counts(String scope, String status, Set<String> identities, int pageNo, int pageSize, boolean countOnly) {
            this.scope = scope;
            this.status = status;
            this.identities = identities;
            this.offset = (pageNo - 1L) * pageSize;
            this.limit = countOnly ? 0 : pageSize;
        }

        void add(String no, String person, String state) {
            all.add(no, state);
            String owner = text(person).replace('（', '(').replace('）', ')').replace('／', '/');
            int slash = owner.indexOf('/');
            if (identities.contains(slash < 0 ? owner : owner.substring(0, slash).trim())) mine.add(no, state);
        }

        Result result() {
            boolean personal = "mine".equals(scope) || ("auto".equals(scope) && mine.size > 0);
            Bucket selected = personal ? mine : all;
            selected.counts.put("全部", selected.size);
            return new Result(selected.page, selected.matches, personal ? "mine" : "all",
                    selected.counts, Map.of("全部", all.size, "我的", mine.size));
        }

        private final class Bucket {
            final Map<String, Integer> counts = new LinkedHashMap<>();
            final List<String> page = new ArrayList<>();
            int size, matches;
            void add(String no, String state) {
                size++;
                counts.merge(state, 1, Integer::sum);
                if (status.isEmpty() || "全部".equals(status) || status.equals(state)) {
                    if (matches >= offset && page.size() < limit) page.add(no);
                    matches++;
                }
            }
        }
    }
}
