package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.sql.Timestamp;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Set;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** 个人待办及通知。角标与明细必须走相同的账号、面板和当前节点过滤。 */
@Service
public class PortalNotificationService {

    private static final DateTimeFormatter TIME_FORMAT = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");
    private static final int LIST_LIMIT = 100;

    private final JdbcTemplate jdbc;
    private final PanelRegistry registry;
    private final DevTaskService devTaskService;

    private final MessageService messages;
    private final PanelPermissionService permissions;

    public PortalNotificationService(JdbcTemplate jdbc, PanelRegistry registry, DevTaskService devTaskService,
                                     MessageService messages, PanelPermissionService permissions) {
        this.jdbc = jdbc;
        this.registry = registry;
        this.devTaskService = devTaskService;
        this.messages = messages;
        this.permissions = permissions;
    }

    public Map<String, Integer> badge(String userName) {
        Map<String, Integer> result = new LinkedHashMap<>();
        try (var trace = new PortalReadTrace("badge", "approvalTasks")) {
            result.put("todo", messages.approvalTasks(userName).size());
            trace.next("unread");
            result.put("msg", messages.unreadCount(userName));
            result.put("message", 0); // 历史操作日志全部为已读，不参与提示。
            trace.next("permissions");
            var grants = permissions.permsOf(userName);
            Set<String> panels = permissions.isAdmin(userName) ? Set.of("*") : PanelPermissionService.visiblePanelsOf(grants);
            trace.next("stock");
            result.put("alarm", canSeeAlarms(grants) ? alarmCount() : 0);
            trace.next("development");
            result.put("dev", panels.isEmpty() ? 0 : devTaskService.pendingFor(userName, panels, LIST_LIMIT).size());
        }
        return result;
    }

    public List<Map<String, Object>> list(String userName, String type) {
        return switch (type == null ? "" : type) {
            case "todo" -> todos(messages.approvalTasks(userName));
            case "message" -> messages(userName);
            case "alarm" -> alarms(userName);
            case "dev" -> devTasks(userName);
            default -> List.of();
        };
    }

    private List<Map<String, Object>> todos(List<ApprovalInbox.Task> tasks) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (var task : tasks) {
            String name = panelName(task.panel());
            String submitter = text(task.submitter(), "未知账号");
            String title = name + " " + task.no() + " " + task.label();
            var item = base("todo:" + task.kind() + ':' + task.panel() + ':' + task.no(), "todo",
                    title, task.at(), "提交人「" + submitter + "」：" + title, task.panel(), task.no());
            item.put("panelName", name);
            item.put("state", task.label());
            item.put("submitter", submitter);
            item.put("actionLabel", "去审批");
            out.add(item);
        }
        return out;
    }

    /** 旧客户端仍读操作日志，限制为本人，不再返回全账套最近操作。 */
    private List<Map<String, Object>> messages(String userName) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT TOP " + LIST_LIMIT + " ID, USERID, RQ, MODULENA, GN, REMARK, COMM"
                        + " FROM s_log WHERE USERID = ? ORDER BY ID DESC", userName);
        List<Map<String, Object>> result = new ArrayList<>();
        for (Map<String, Object> row : rows) {
            String module = text(row.get("MODULENA"), "系统");
            String gn = text(row.get("GN"), "");
            String remark = text(row.get("REMARK"), "");
            String comm = text(row.get("COMM"), "");
            Timestamp time = toTimestamp(row.get("RQ"));
            Map<String, Object> item = base("message:" + row.get("ID"), "message",
                    module + (gn.isBlank() ? "" : " · " + gn), time,
                    (comm.isBlank() ? "" : comm + " ") + "用户 " + text(row.get("USERID"), "-")
                            + (gn.isBlank() ? "" : " " + gn) + (remark.isBlank() ? "" : "(" + remark + ")"),
                    null, null);
            item.put("read", true);
            result.add(item);
        }
        return result;
    }

    private static final String BELOW_LIMIT = " FROM kucun WHERE ISNULL(asp_cancel,'N') <> 'Y'"
            + " AND yl IS NOT NULL AND [预警数量] > 0 AND yl < [预警数量]";

    private static boolean canSeeAlarms(Map<String, Set<String>> grants) {
        // 个人预警只提示明确负责预警配置的角色。超管的兜底操作权不代表要处理每条预警。
        var stock = grants.getOrDefault("STOCK_STATUS", Set.of());
        return stock.contains("view") && stock.contains(PanelPermissionService.PERM_WARN);
    }

    private int alarmCount() {
        return jdbc.queryForObject("SELECT COUNT(*) FROM (SELECT TOP " + LIST_LIMIT
                + " 1 AS hit" + BELOW_LIMIT + ") hits", Integer.class);
    }

    /** 只提示已设置正数阈值且实际低于阈值的库存，未配置预警的批次不产生个人待办。 */
    private List<Map<String, Object>> alarms(String userName) {
        if (!canSeeAlarms(permissions.permsOf(userName))) return List.of();
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT TOP " + LIST_LIMIT + " wzdm, ckdm, lot_no, yl, [预警数量] AS thr" + BELOW_LIMIT + " ORDER BY yl");
        List<Map<String, Object>> result = new ArrayList<>();
        for (Map<String, Object> row : rows) {
            String code = text(row.get("wzdm"), "-");
            String warehouse = text(row.get("ckdm"), "未指定仓库");
            Map<String, Object> item = base("alarm:" + warehouse + ':' + code + ':' + text(row.get("lot_no"), ""),
                    "alarm", "低库存:" + code + "(" + warehouse + ")", null,
                    "库存台账显示「" + code + "」在「" + warehouse + "」的结余为 "
                            + row.get("yl") + ",低于预警阈值 " + row.get("thr") + "。",
                    "STOCK_STATUS", null);
            item.put("warehouse", warehouse);
            item.put("inventoryCode", code);
            item.put("quantity", row.get("yl"));
            item.put("threshold", row.get("thr"));
            item.put("actionLabel", "查看库存");
            result.add(item);
        }
        return result;
    }

    /** 产品开发:仅本人被指派且可见的未开发产品。 */
    private List<Map<String, Object>> devTasks(String userName) {
        Set<String> panels = permissions.isAdmin(userName) ? Set.of("*") : permissions.visiblePanels(userName);
        if (panels.isEmpty()) return List.of();
        List<Map<String, Object>> rows = devTaskService.pendingFor(userName, panels, LIST_LIMIT);
        List<Map<String, Object>> result = new ArrayList<>();
        for (Map<String, Object> r : rows) {
            String code = text(r.get("产品编号"), "-");
            String name = text(r.get("产品名称"), "");
            String panel = String.valueOf(r.get("panelCode"));
            String panelName = text(r.get("panelName"), panel);
            Map<String, Object> item = base("dev:" + code + ':' + panel, "dev",
                    "产品开发:" + code + (name.isBlank() ? "" : " " + name), toTimestamp(r.get("下发时间")),
                    "产品「" + code + "」已下发到" + panelName + ",请开展研发设计(当前:未开发)。",
                    panel, null);
            item.put("productCode", code);
            item.put("productName", name);
            item.put("status", r.get("status"));
            item.put("dispatcher", r.get("下发人"));
            item.put("actionLabel", "去开发");
            result.add(item);
        }
        return result;
    }

    private Timestamp toTimestamp(Object v) {
        if (v instanceof Timestamp t) return t;
        if (v instanceof java.time.LocalDateTime l) return Timestamp.valueOf(l);
        return null;
    }

    private Map<String, Object> base(String id, String type, String title, Timestamp time,
                                     String content, String panelCode, String formNo) {
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("id", id);
        item.put("type", type);
        item.put("title", title);
        item.put("time", time == null ? java.time.LocalDateTime.now().format(TIME_FORMAT)
                : time.toLocalDateTime().format(TIME_FORMAT));
        item.put("read", true);
        item.put("content", content);
        item.put("panelCode", panelCode);
        item.put("formNo", formNo);
        item.put("targetPath", panelCode == null ? "" : "/panelx/list/" + panelCode);
        return item;
    }

    private String panelName(String panelCode) {
        try {
            return registry.panel(panelCode).name();
        } catch (Exception e) {
            return panelCode;
        }
    }

    private String text(Object value, String fallback) {
        return value == null || String.valueOf(value).isBlank() ? fallback : String.valueOf(value);
    }
}
