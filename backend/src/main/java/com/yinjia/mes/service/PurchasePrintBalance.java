package com.yinjia.mes.service;

import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;

/** 单位均为订单行单位。历史纸面不改写，按有效关联重建每次送货的待收量。 */
public final class PurchasePrintBalance {
    private PurchasePrintBalance() {}

    record Ticket(String doc, long created, double qty) {}
    record Receipt(String doc, long created, double qty) {
        Receipt { doc = doc == null || doc.isBlank() ? null : doc.trim(); }
    }

    // 有标签的收货精确核销原送货单。旧材料码及普通行没有纸面外键时，只核销当时已有的待收量。
    static Map<String, Double> outstanding(List<Ticket> tickets, List<Receipt> receipts) {
        Map<String, Double> left = new LinkedHashMap<>();
        for (Ticket t : tickets) left.merge(t.doc(), t.qty(), Double::sum);
        for (Receipt r : receipts) {
            if (r.doc() != null) left.computeIfPresent(r.doc(), (k, n) -> Math.max(0, n - r.qty()));
        }
        for (Receipt r : receipts) {
            if (r.doc() != null) continue;
            double rest = r.qty();
            for (Ticket t : tickets) {
                if (rest <= 0 || t.created() > r.created()) break;
                double take = Math.min(rest, left.get(t.doc()));
                left.put(t.doc(), left.get(t.doc()) - take);
                rest -= take;
            }
        }
        return left;
    }

    record Line(double sent, Map<String, Double> waiting) {
        double pending() { return waiting.values().stream().mapToDouble(Double::doubleValue).sum(); }
    }
    static final Line EMPTY = new Line(0, Map.of());

    static Map<Integer, Line> load(JdbcTemplate jdbc, String order) {
        Map<Integer, List<Ticket>> tickets = new HashMap<>();
        Map<Integer, List<Receipt>> receipts = new HashMap<>();
        Map<Integer, Double> sent = new HashMap<>();
        jdbc.query("""
                SELECT d.采购订单行id,h.单据编号,COALESCE(h.asp_time1,h.打印时间),d.打印数量
                FROM bd_pu_print h JOIN bl_pu_print d ON d.单据编号=h.单据编号
                WHERE h.采购订单号=? AND h.打印版式=N'无金额'
                  AND ISNULL(h.asp_cancel,'N')<>'Y' AND ISNULL(d.asp_cancel,'N')<>'Y'
                ORDER BY COALESCE(h.asp_time1,h.打印时间),d.id
                """, rs -> {
            var time = rs.getTimestamp(3);
            tickets.computeIfAbsent(rs.getInt(1), k -> new ArrayList<>())
                    .add(new Ticket(rs.getString(2), time == null ? Long.MAX_VALUE : time.getTime(), rs.getDouble(4)));
        }, order);
        for (var link : PurchaseReceiptLinks.load(jdbc, List.of(order), false)) {
            String key = link.key();
            if (key == null || !key.startsWith(order + "#")) continue;
            String[] parts = key.substring(order.length() + 1).split("@", 2);
            int id;
            try { id = Integer.parseInt(parts[0]); } catch (NumberFormatException e) { continue; }
            sent.merge(id, link.qty(), Double::sum);
            // 旧材料码无来源打印单号，跟普通生单一样按当时已打印的先后顺序核销。
            String doc = parts.length == 1 ? null : link.doc();
            receipts.computeIfAbsent(id, k -> new ArrayList<>())
                    .add(new Receipt(doc, link.time(), link.qty()));
        }
        Map<Integer, Line> result = new HashMap<>();
        sent.forEach((id, qty) -> result.put(id, new Line(qty, Map.of())));
        tickets.forEach((id, rows) -> result.put(id, new Line(sent.getOrDefault(id, 0d),
                outstanding(rows, receipts.getOrDefault(id, List.of())))));
        return result;
    }

    /** 已转单但金蝶尚未同步时，用有效生单净额兜住间隙。退货只冲一次，历史已送不复活为待收。 */
    static double occupied(double sent, double returned, double executed, double inFlight) {
        return Math.max(inFlight, Math.max(0, sent - returned - executed));
    }

    static void decorate(Map<String, Object> row, Map<String, Object> guard, Line line,
                         double qty, double returned, Object executedValue) {
        Object un = guard.get("金蝶未入库数量");
        double executed = Math.max(0, number(executedValue, qty - number(un, qty)));
        double unexecuted = Math.max(0, number(un, qty - executed));
        double occ = occupied(line.sent(), returned, executed, number(guard.get("在途占用数量"), 0));
        double available = Math.min(Math.max(0, qty - executed), unexecuted) - occ;
        guard.put("在途占用数量", round(occ));
        guard.put("可用数量", round(available));
        guard.put("占用满", unexecuted > 0 && available <= 0.000001 && occ > 0);
        row.put("已打印待收货", round(line.pending()));
        row.put("已执行数量", round(executed));
        row.put("未执行数量", round(unexecuted));
        row.put("已退货数量", round(returned));
        row.put("累计已送", round(line.sent()));
    }

    private static double number(Object v, double fallback) {
        if (v == null || v.toString().isBlank()) return fallback;
        return Double.parseDouble(v.toString().trim());
    }
    private static double round(double n) { return Math.round(n * 10000d) / 10000d; }

    /** 分批生单仍按原行、材料码行独立校验。只在订单行合计时合并两种键。 */
    public static Map<String, Double> totals(Map<String, Double> raw) {
        Map<String, Double> totals = new HashMap<>();
        raw.forEach((k, n) -> {
            if (k != null) totals.merge(GenerationStatusService.orderKey(k), n, Double::sum);
        });
        return totals;
    }

    static void lock(JdbcTemplate jdbc, String no) {
        jdbc.queryForList("SELECT 单据编号 FROM bd_pu_order WITH (UPDLOCK,HOLDLOCK) WHERE 单据编号=?", no);
    }
}
