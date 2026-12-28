package com.yinjia.mes.service;

import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;

/** 同一暂收明细合并多条来源时，旧记录可能在每条关联上都保存了整行数量。
 * 只在合计超出真实暂收量时重新分摊，材料码按原打印量优先，余量归普通行。
 * 不同暂收行即使数量、批次相同也独立计算，不改写历史关联。 */
final class PurchaseReceiptLinks {
    private PurchaseReceiptLinks() {}

    record Link(String order, String key, String target, String line, String batch,
                long time, String doc, double qty, Double received, Double printed) {
        Link withQty(double amount) {
            return new Link(order, key, target, line, batch, time, doc, amount, received, printed);
        }
    }

    static List<Link> allocate(List<Link> links) {
        Map<String, List<Link>> groups = new LinkedHashMap<>();
        List<Link> result = new ArrayList<>();
        for (Link link : links) {
            if (link.received == null || link.line == null) result.add(link);
            else groups.computeIfAbsent(link.line, k -> new ArrayList<>()).add(link);
        }
        for (List<Link> group : groups.values()) {
            double left = group.getFirst().received;
            if (group.size() == 1 || group.stream().mapToDouble(Link::qty).sum() <= left + 0.000001) {
                result.addAll(group);
                continue;
            }
            group.sort(Comparator.comparing(l -> l.printed == null));
            for (Link l : group) {
                double take = Math.min(left, l.printed == null ? l.qty : Math.min(l.printed, l.qty));
                if (take > 0) result.add(l.withQty(take));
                left -= Math.max(0, take);
            }
        }
        result.sort(Comparator.comparingLong(Link::time));
        return result;
    }

    static List<Link> load(JdbcTemplate jdbc, List<String> orders, boolean recvOnly) {
        if (orders.isEmpty()) return List.of();
        String marks = String.join(",", Collections.nCopies(orders.size(), "?"));
        String sql = """
                SELECT f.source_form_no,f.source_line_key,f.target_form_no,f.target_line_key,f.batch_no,
                       f.create_time,h.来源打印单号,f.linked_quantity,d.数量,l.打印数量
                FROM form_flow_link f
                LEFT JOIN sl_recv_detail d ON f.target_panel_code='QC_RECV' AND d.单据编号=f.target_form_no
                  AND d.id=TRY_CAST(SUBSTRING(f.target_line_key,LEN(f.target_form_no)+2,30) AS int)
                  AND f.target_line_key=CONCAT(f.target_form_no,'#',d.id)
                LEFT JOIN bl_pu_label l ON l.id=TRY_CAST(SUBSTRING(f.source_line_key,
                    NULLIF(CHARINDEX('@',f.source_line_key),0)+1,30) AS int)
                  AND f.source_line_key=CONCAT(f.source_form_no,'#',l.采购订单行id,'@',l.id)
                LEFT JOIN bd_pu_label h ON h.单据编号=l.单据编号 AND h.采购订单号=f.source_form_no
                WHERE f.source_panel_code='PU_ORDER' AND f.link_status='ACTIVE' AND f.source_form_no IN (
                """ + marks + ")" + (recvOnly ? " AND f.target_panel_code='QC_RECV'" : "")
                + " ORDER BY f.create_time,f.id";
        return allocate(jdbc.query(sql, (rs, n) -> {
            var time = rs.getTimestamp(6);
            return new Link(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4),
                    rs.getString(5), time == null ? Long.MIN_VALUE : time.getTime(), rs.getString(7),
                    rs.getDouble(8), rs.getObject(9) == null ? null : rs.getDouble(9),
                    rs.getObject(10) == null ? null : rs.getDouble(10));
        }, orders.toArray()));
    }
}
