package com.yinjia.mes.service;

import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/** 手动生单的来源行占用。与 PushGenerateHandler 使用相同的行键及退货规则。 */
@Service
public class GenerationStatusService {
    public static final Set<String> STATES = Set.of("未生单", "部分生单", "已生单");
    // QC_RECV 同时分流到检验和免检入库。销售订单不计隐藏的生产工单动作。
    private static final Map<String, List<String>> TARGETS = Map.of(
            "PU_ORDER", List.of("QC_RECV"),
            "QC_RECV", List.of("QC_INSP", "PURCHASE_IN"),
            "SO_ORDER", List.of("SALE_OUT"));
    private final JdbcTemplate jdbc;
    private final PanelRegistry registry;
    private final BatchService batches;

    public GenerationStatusService(JdbcTemplate jdbc, PanelRegistry registry, BatchService batches) {
        this.jdbc = jdbc;
        this.registry = registry;
        this.batches = batches;
    }

    public static boolean supports(String panelCode) {
        return panelCode != null && TARGETS.containsKey(panelCode);
    }

    public Map<String, String> statuses(String panelCode, List<String> docNos) {
        if (!supports(panelCode) || docNos.isEmpty()) return Map.of();
        Map<String, String> result = new LinkedHashMap<>();
        var def = registry.panel(panelCode);
        for (int i = 0; i < docNos.size(); i += 500) {
            load(def, docNos.subList(i, Math.min(i + 500, docNos.size())), result);
        }
        return result;
    }

    private void load(PanelRegistry.PanelDef def, List<String> numbers, Map<String, String> result) {
        String marks = String.join(",", Collections.nCopies(numbers.size(), "?"));
        List<String> targets = TARGETS.get(def.code());
        List<String> args = new ArrayList<>();
        args.add(def.code());
        args.addAll(targets);
        args.addAll(numbers);
        Map<String, Double> used = new HashMap<>();
        Set<String> linked = new HashSet<>();
        if ("PU_ORDER".equals(def.code())) {
            for (var link : PurchaseReceiptLinks.load(jdbc, numbers, true)) {
                if (link.key() == null || link.qty() <= 0) continue;
                linked.add(link.order());
                used.merge(orderKey(link.key()), link.qty(), Double::sum);
            }
        } else jdbc.query("SELECT source_form_no,source_line_key,SUM(linked_quantity) FROM form_flow_link"
                + " WHERE link_status='ACTIVE' AND source_panel_code=? AND target_panel_code IN ("
                + String.join(",", Collections.nCopies(targets.size(), "?")) + ")"
                + " AND source_form_no IN (" + marks + ") GROUP BY source_form_no,source_line_key",
                rs -> {
                    String key = rs.getString(2);
                    if (key == null || rs.getDouble(3) <= 0) return;
                    linked.add(rs.getString(1));
                    used.merge(orderKey(key), rs.getDouble(3), Double::sum);
                }, args.toArray());
        numbers.forEach(no -> result.put(no, "未生单"));
        if (linked.isEmpty()) return;

        boolean purchase = "PU_ORDER".equals(def.code());
        Map<String, Map<String, Double>> returned = purchase
                ? batches.returnedByOrders(List.copyOf(linked)) : Map.of();
        String line = purchase ? column(def, "行号", "采购订单行号", "源单行号") : "NULL";
        Map<String, Progress> byNo = new HashMap<>();
        jdbc.query("SELECT [" + def.groupCol() + "], id, " + column(def, "数量") + ", " + line
                + " FROM " + def.lineTable() + " WHERE ISNULL(asp_cancel,'N')<>'Y' AND ["
                + def.groupCol() + "] IN (" + marks + ")", rs -> {
                    String no = rs.getString(1);
                    double sent = used.getOrDefault(no + "#" + rs.getString(2), 0d);
                    double ret = returned.getOrDefault(no, Map.of())
                            .getOrDefault(BatchService.normLineNo(rs.getString(4)), 0d);
                    byNo.computeIfAbsent(no, ignored -> new Progress()).add(rs.getDouble(3), sent, ret);
                }, numbers.toArray());
        byNo.forEach((no, progress) -> result.put(no, progress.state()));
    }

    private static String column(PanelRegistry.PanelDef def, String... labels) {
        for (String label : labels) {
            var f = def.byLabel(label);
            if (f != null && f.col() != null && !f.col().isBlank()) return "[" + f.col() + "]";
        }
        return "NULL";
    }

    // 已打印隔离行在生单后按原始行累计，打印本身不计生单。
    static String orderKey(String key) {
        int at = key.indexOf('@', key.lastIndexOf('#') + 1);
        return at < 0 ? key : key.substring(0, at);
    }

    static final class Progress {
        private boolean generated;
        private boolean remaining;

        void add(double qty, double sent, double returned) {
            if (qty <= 0) return;
            generated |= sent > 0;
            remaining |= qty - sent + BatchService.effectiveReturned(sent, returned) > 0.000001;
        }

        String state() {
            return !generated ? "未生单" : remaining ? "部分生单" : "已生单";
        }
    }
}