package com.yinjia.mes.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;

/** 产品信息表第 2、3 节的独立确认。整单的提交、撤回、一级及二级审批不推进或清除此确认。 */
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
    public record Status(String state, String operator, String time) {}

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
        perm.requirePanelView(PANEL);
        return check(sheet, false);
    }

    @Transactional
    public Status approve(Sheet sheet) {
        perm.requirePanelView(PANEL);
        perm.requireAnyPerm(PANEL, "规格与BOM审批", "bomapprove");
        return check(sheet, true);
    }

    private Status check(Sheet sheet, boolean approve) {
        if (sheet == null || sheet.docNo() == null || sheet.docNo().isBlank()
                || sheet.head() == null || sheet.items() == null || sheet.items().stream().anyMatch(Objects::isNull))
            throw new IllegalArgumentException("请先保存规格与BOM");
        String no = sheet.docNo().trim();
        Content saved = savedContent(registry.panel(PANEL), no, approve);
        if (saved == null || !saved.equals(Content.of(sheet.head(), sheet.items()))) {
            if (approve) throw new IllegalStateException("规格与BOM已变化，请刷新后核对");
            return new Status("STALE", "", "");
        }
        if (saved.empty()) {
            if (approve) throw new IllegalStateException("请先填写并保存规格与BOM");
            return new Status("EMPTY", "", "");
        }
        String fingerprint = saved.fingerprint();
        Stamp previous = last(no);
        if (previous != null && previous.matches(fingerprint)) return previous.status();
        if (!approve) return new Status(previous == null ? "PENDING" : "CHANGED", "", "");
        append(no, "BOM_APPROVE", "APPROVED", SecurityContextHolder.getContext().getAuthentication().getName(), fingerprint);
        return last(no).status();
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

    private record Stamp(boolean approved, String fingerprint, String operator, String time) {
        boolean matches(String current) { return approved && current.equals(fingerprint); }
        Status status() { return new Status("APPROVED", operator, time); }
    }

    private Stamp last(String no) {
        var rows = jdbc.query("SELECT TOP 1 a.action, a.opinion, COALESCE(NULLIF(u.real_name,N''),a.operator),"
                        + " CONVERT(varchar(19),a.create_time,120) FROM yj_form_approval a"
                        + " LEFT JOIN yj_user u ON u.username = a.operator"
                        + " WHERE a.panel_code = ? AND a.form_no = ? ORDER BY a.id DESC",
                (rs, i) -> new Stamp("BOM_APPROVE".equals(rs.getString(1)), rs.getString(2),
                        rs.getString(3), rs.getString(4)), TRAIL, no);
        return rows.isEmpty() ? null : rows.getFirst();
    }

    private void append(String no, String action, String result, String operator, String fingerprint) {
        jdbc.update("INSERT INTO yj_form_approval (panel_code, form_no, action, result, node_no, operator, opinion, create_time)"
                + " VALUES (?, ?, ?, ?, 0, ?, ?, SYSDATETIME())", TRAIL, no, action, result, operator, fingerprint);
    }
}
