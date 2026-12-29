package com.yinjia.mes.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;

/** 产品信息表第 2、3 节独立签认。提交人撤回整单时，同步撤销有效签认。 */
@Service
public class ProductBomApprovalService {
    static final String PANEL = "RD_PROD_INFO";
    // 单独的留痕范围，避免覆盖 PendingApproval 判定当前节点所需的末条 SUBMIT。
    static final String TRAIL = "RD_PROD_INFO_BOM";
    private static final List<String> SIZE = List.of("整体外径", "整体内径", "整体长度", "炭棒外径", "炭棒内径", "炭棒长度");
    private static final List<String> BOM = List.of("物料编号", "物料名称", "尺寸规格", "数量");
    private static final ObjectMapper JSON = new ObjectMapper();
    private final JdbcTemplate jdbc;
    private final PanelRegistry registry;
    private final PanelPermissionService perm;

    public ProductBomApprovalService(JdbcTemplate jdbc, PanelRegistry registry, PanelPermissionService perm) {
        this.jdbc = jdbc;
        this.registry = registry;
        this.perm = perm;
    }

    public record Sheet(String docNo, Map<String, String> head, List<Map<String, String>> items) {}
    public record Status(String state, String operator, String time, String approvalId, boolean canRevoke) {
        private Status(String state) { this(state, "", "", "", false); }
    }
    /** 进度查询只公开当前有效签名，不下发明细、指纹、签认版本或操作权限。 */
    public record Progress(String state, String operator, String time) {}
    private enum Action { STATUS, APPROVE, REVOKE }

    /** 字段固定顺序，保留相同物料的多行和顺序，忽略界面自动补的全空占位行。 */
    record Content(List<String> dimensions, List<List<String>> materials) {
        static Content of(Map<String, ?> head, List<? extends Map<String, ?>> items) {
            return new Content(values(head, SIZE), items.stream().map(row -> values(row, BOM))
                    .filter(row -> row.stream().anyMatch(v -> !v.isBlank())).toList());
        }

        private static List<String> values(Map<String, ?> row, List<String> labels) {
            return labels.stream().map(label -> Objects.toString(row.get(label), "")).toList();
        }

        boolean empty() {
            return materials.isEmpty() || dimensions.stream().allMatch(String::isBlank);
        }

        String fingerprint() {
            try {
                byte[] hash = MessageDigest.getInstance("SHA-256").digest(JSON.writeValueAsBytes(this));
                return HexFormat.of().formatHex(hash);
            } catch (NoSuchAlgorithmException | JsonProcessingException e) {
                throw new IllegalStateException("无法核对规格与BOM", e);
            }
        }
    }

    @Transactional(readOnly = true)
    public Status status(Sheet sheet) {
        return check(sheet, Action.STATUS, null);
    }

    @Transactional
    public Status approve(Sheet sheet) {
        return check(sheet, Action.APPROVE, null);
    }

    @Transactional
    public Status revoke(Sheet sheet, String approvalId) {
        return check(sheet, Action.REVOKE, approvalId);
    }

    private Status check(Sheet sheet, Action action, String approvalId) {
        perm.requirePanelView(PANEL);
        boolean write = action != Action.STATUS;
        if (write) perm.requireAnyPerm(PANEL, "规格与BOM审批", "bomapprove");
        if (sheet == null || sheet.docNo() == null || sheet.docNo().isBlank()
                || sheet.head() == null || sheet.items() == null || sheet.items().stream().anyMatch(Objects::isNull))
            throw new IllegalArgumentException("请先保存规格与BOM");
        String no = sheet.docNo().trim();
        Content saved = savedContent(registry.panel(PANEL), no, write);
        if (saved == null || !saved.equals(Content.of(sheet.head(), sheet.items()))) {
            if (write) throw new IllegalStateException("规格与BOM已变化，请刷新后核对");
            return new Status("STALE");
        }
        if (saved.empty()) {
            if (write) throw new IllegalStateException("请先填写并保存规格与BOM");
            return new Status("EMPTY");
        }
        Stamp previous = last(no);
        Progress current = progressOf(saved, previous);
        boolean approved = "APPROVED".equals(current.state());
        String user = SecurityContextHolder.getContext().getAuthentication().getName();
        if (action == Action.REVOKE) {
            // 同一份内容可能已被弃审后重新签认。锁头后再核对留痕 id，不能撤销另一次签认。
            if (!approved || !previous.id().equals(approvalId))
                throw new IllegalStateException("规格与BOM审批记录已变化，请刷新后核对");
            if (!canRevoke(previous, user))
                throw new AccessDeniedException("仅原审批人或管理员可弃审规格与BOM");
            appendRevocation(no, user);
            return new Status("PENDING");
        }
        if (approved) return previous.status(canRevoke(previous, user));
        if (!write) return new Status(current.state());
        append(no, "BOM_APPROVE", "APPROVED", user, saved.fingerprint());
        return last(no).status(true);
    }

    private static Progress progressOf(Content saved, Stamp previous) {
        if (saved.empty()) return new Progress("EMPTY", "", "");
        if (previous == null || previous.revoked()) return new Progress("PENDING", "", "");
        if (!previous.matches(saved.fingerprint())) return new Progress("CHANGED", "", "");
        return new Progress("APPROVED", previous.operator(), previous.time());
    }

    /** 仅供已鉴权的研发概览使用。全表概览按单号批量关联，不能按产品编号串用其他单的签认。 */
    Map<String, Progress> progressByDoc() {
        var def = registry.panel(PANEL);
        String key = "[" + def.groupCol() + "]";
        String active = " WHERE ISNULL(asp_cancel,'N') <> 'Y' AND " + key + " IS NOT NULL";
        var heads = jdbc.queryForList("SELECT " + key + " AS docNo, " + columns(def, SIZE)
                + " FROM [" + def.headTable() + "] h" + active
                + " AND NOT EXISTS (SELECT 1 FROM yj_doc_status s WHERE s.panel_code = ?"
                + " AND s.doc_no = h." + key + " AND s.canceled = 'Y')", PANEL);
        if (heads.isEmpty()) return Map.of();
        var lines = jdbc.queryForList("SELECT " + key + " AS docNo, " + columns(def, BOM)
                + " FROM [" + def.lineTable() + "]" + active + " ORDER BY " + key + ", " + SpecDetailOrder.orderBy(PANEL, ""))
                .stream().collect(Collectors.groupingBy(row -> row.get("docNo").toString().trim()));
        var stamps = latestStamps(jdbc, List.of());
        Map<String, Progress> result = new HashMap<>();
        for (var head : heads) {
            String no = head.get("docNo").toString().trim();
            var saved = Content.of(head, lines.getOrDefault(no, List.of()));
            result.put(no, progressOf(saved, stamps.get(no)));
        }
        return result;
    }

    /** 产品搜索复用 loadDocs 已按纸面顺序读取的明细。只补本页的专项状态，不返回签认信息。 */
    @SuppressWarnings("unchecked")
    static void fillPreviewStates(JdbcTemplate jdbc, List<Map<String, Object>> rows) {
        if (rows.isEmpty()) return;
        var numbers = rows.stream().map(row -> row.get("编号").toString().trim()).toList();
        Map<String, Stamp> stamps;
        try {
            stamps = latestStamps(jdbc, numbers);
        } catch (org.springframework.dao.DataAccessException e) {
            org.slf4j.LoggerFactory.getLogger(ProductBomApprovalService.class)
                    .warn("产品搜索读取规格与BOM审批失败，保留整单状态", e);
            rows.forEach(row -> row.put("BOM审核状态", "ERROR"));
            return;
        }
        for (var row : rows) {
            var detail = (Map<?, ?>) row.get("detail");
            var items = (List<Map<String, Object>>) detail.get("items");
            var stamp = stamps.get(row.get("编号").toString().trim());
            row.put("BOM审核状态", progressOf(Content.of(row, items), stamp).state());
        }
    }

    /** 研发概览读全部，产品搜索限定本页单号（最多 200 个）。 */
    private static Map<String, Stamp> latestStamps(JdbcTemplate jdbc, List<String> numbers) {
        var args = new java.util.ArrayList<String>();
        args.add(TRAIL);
        args.addAll(numbers);
        String filter = numbers.isEmpty() ? "form_no IS NOT NULL"
                : "form_no IN (" + String.join(",", java.util.Collections.nCopies(numbers.size(), "?")) + ")";
        Map<String, Stamp> stamps = new HashMap<>();
        jdbc.query("SELECT " + STAMP_FIELDS + " FROM yj_form_approval a"
                        + " JOIN (SELECT MAX(id) AS id FROM yj_form_approval WHERE panel_code = ?"
                        + " AND " + filter + " GROUP BY form_no) latest"
                        + " ON latest.id = a.id LEFT JOIN yj_user u ON u.username = a.operator",
                rs -> { stamps.put(rs.getString("form_no").trim(), stamp(rs)); }, args.toArray());
        return stamps;
    }

    private boolean canRevoke(Stamp stamp, String user) {
        return user.equalsIgnoreCase(stamp.account()) ? perm.hasAnyPerm(PANEL, "bomapprove") : perm.isAdmin(user);
    }

    /** 整单撤回已核验本轮提交人，且 DocEditService 已锁定单头。仅在该事务内联动，不授予单独弃审权。 */
    void revokeOnWithdrawal(PanelRegistry.PanelDef def, String no, String actor) {
        Stamp previous = last(no);
        if (previous == null || !previous.approved()) return;
        Content saved = savedContent(def, no, false);
        if (saved != null && "APPROVED".equals(progressOf(saved, previous).state()))
            appendRevocation(no, actor);
    }

    private void appendRevocation(String no, String user) {
        append(no, "BOM_REVOKE", "REVOKED", user, null);
    }

    /** 保存方已更新并锁定头行。在同一事务追加失效事件，即使之后改回原值也必须重新确认。 */
    void expireIfChanged(PanelRegistry.PanelDef def, String no, String user) {
        Stamp previous = last(no);
        if (previous == null || !previous.approved()) return;
        Content saved = savedContent(def, no, false);
        if (saved == null || !previous.matches(saved.fingerprint()))
            append(no, "BOM_EXPIRE", "EXPIRED", user, null);
    }

    private Content savedContent(PanelRegistry.PanelDef def, String no, boolean lock) {
        // 签核先锁头，再读行，与保存顺序一致。另一人同时签核只能看到已确认状态。
        String hint = lock ? " WITH (UPDLOCK,HOLDLOCK)" : "";
        String active = " WHERE [" + def.groupCol() + "] = ? AND ISNULL(asp_cancel,'N') <> 'Y'";
        var heads = jdbc.queryForList("SELECT " + columns(def, SIZE) + " FROM [" + def.headTable() + "]"
                + hint + active + " AND NOT EXISTS (SELECT 1 FROM yj_doc_status"
                + " WHERE panel_code = ? AND doc_no = ? AND canceled = 'Y')", no, PANEL, no);
        if (heads.size() != 1) return null;
        var rows = jdbc.queryForList("SELECT " + columns(def, BOM) + " FROM [" + def.lineTable() + "]"
                + hint + active + " ORDER BY " + SpecDetailOrder.orderBy(PANEL, ""), no);
        return Content.of(heads.getFirst(), rows);
    }

    private static String columns(PanelRegistry.PanelDef def, List<String> labels) {
        return labels.stream().map(label -> {
            var field = def.byLabel(label);
            if (field == null) throw new IllegalStateException("产品信息表缺少字段 " + label);
            return "[" + field.col().replace("]", "]]") + "] AS [" + label + "]";
        }).collect(Collectors.joining(", "));
    }

    private record Stamp(String id, String action, String fingerprint, String account, String operator, String time) {
        boolean approved() { return "BOM_APPROVE".equals(action); }
        boolean revoked() { return "BOM_REVOKE".equals(action); }
        boolean matches(String current) { return approved() && current.equals(fingerprint); }
        Status status(boolean canRevoke) { return new Status("APPROVED", operator, time, id, canRevoke); }
    }

    private static final String STAMP_FIELDS = "a.id, a.action, a.opinion, a.operator,"
            + " COALESCE(NULLIF(u.real_name,N''),a.operator) AS displayName,"
            + " CONVERT(varchar(19),a.create_time,120) AS signedAt, a.form_no";

    private static Stamp stamp(ResultSet rs) throws SQLException {
        return new Stamp(rs.getString("id"), rs.getString("action"), rs.getString("opinion"),
                rs.getString("operator"), rs.getString("displayName"), rs.getString("signedAt"));
    }

    private Stamp last(String no) {
        var rows = jdbc.query("SELECT TOP 1 " + STAMP_FIELDS + " FROM yj_form_approval a"
                        + " LEFT JOIN yj_user u ON u.username = a.operator"
                        + " WHERE a.panel_code = ? AND a.form_no = ? ORDER BY a.id DESC",
                (rs, i) -> stamp(rs), TRAIL, no);
        return rows.isEmpty() ? null : rows.getFirst();
    }

    private void append(String no, String action, String result, String operator, String fingerprint) {
        jdbc.update("INSERT INTO yj_form_approval (panel_code, form_no, action, result, node_no, operator, opinion, create_time)"
                + " VALUES (?, ?, ?, ?, 0, ?, ?, SYSDATETIME())", TRAIL, no, action, result, operator, fingerprint);
    }
}
