package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;

import java.util.*;
import java.util.stream.Collectors;

/** 车间不再新增申请和仓库已办结是两个条件。只读取实际发生的单据，不用 BOM 差额推断意图。 */
public final class WoPickRequestService {
    private WoPickRequestService() {}

    private static final String SQL = """
            SELECT p.pl_no,p.pl_xc,%s AS 限制,
                   a.请领单, o.单据编号 AS 领料单, t.单据编号 AS 退料单
            FROM dbo.plang p
            OUTER APPLY (SELECT TOP 1 COALESCE(NULLIF(d.领料单号,N''),CONVERT(nvarchar(30),d.id)) AS 请领单
                         FROM dbo.wo_pick_doc d WHERE d.工单号=p.pl_no AND d.工单行号=p.pl_xc
                         AND d.状态=N'未完成' AND ISNULL(d.asp_cancel,'N')<>'Y' ORDER BY d.id) a
            OUTER APPLY (%s) o
            OUTER APPLY (%s) t
            WHERE ISNULL(p.asp_cancel,'N')<>'Y' AND p.pl_no IN (
            """.formatted(ProductionOrderGuard.requestRestrictionSql(),
            ProductionClosure.pendingStockSql("bd_material_out","N'MATERIAL_OUT'","p.pl_no","p.pl_xc"),
            ProductionClosure.pendingStockSql("bd_material_ret","N'MATERIAL_RET'","p.pl_no","p.pl_xc"));

    private static String text(Map<String,Object> row, String key) {
        return Objects.toString(row.get(key),"").trim();
    }

    private static int line(Object value) {
        try { return Integer.parseInt(String.valueOf(value)); }
        catch (NumberFormatException ignored) { return 0; }
    }

    private static List<Map<String,Object>> load(JdbcTemplate db, List<String> orders) {
        String marks = String.join(",",Collections.nCopies(orders.size(),"?"));
        return db.queryForList(SQL + marks + ") ORDER BY p.pl_no,p.id",orders.toArray());
    }

    /** 查询本页所涉及工单的全部有效行，不能只汇总当前分页、产品过滤或未开单列表。 */
    public static void enrich(JdbcTemplate db, List<Map<String,Object>> rows) {
        var grouped = rows.stream().collect(Collectors.groupingBy(row -> text(row,"工单号")));
        var orders = new ArrayList<>(grouped.keySet());
        for (int i=0; i<orders.size(); i+=500) {
            var data = load(db,orders.subList(i,Math.min(orders.size(),i+500)));
            var all = data.stream().collect(Collectors.groupingBy(row -> text(row,"pl_no")));
            all.forEach((no,items) -> {
                var status = describe(items);
                for (var target : grouped.getOrDefault(no,List.of())) {
                    var state = status.get(line(target.get("工单行号")));
                    if (state != null) target.putAll(state);
                }
            });
        }
    }

    private static Map<Integer,Map<String,Object>> describe(List<Map<String,Object>> rows) {
        var result = new LinkedHashMap<Integer,Map<String,Object>>();
        int done = 0;
        for (var item : rows) {
            String restriction = text(item,"限制");
            boolean stop = "生产完工".equals(restriction) || "已结案".equals(restriction);
            boolean active = restriction.isEmpty();
            String pending = "", doc = "";
            for (String key : List.of("请领单","领料单","退料单")) {
                doc = text(item,key);
                if (doc.isEmpty()) continue;
                pending = switch (key) {
                    case "请领单" -> "请领单未结单";
                    case "领料单" -> "领料出库待审核";
                    default -> "生产退料待审核";
                };
                break;
            }
            if (stop && pending.isEmpty()) done++;
            Map<String,Object> row = new LinkedHashMap<>();
            row.put("请领状态",stop ? (pending.isEmpty() ? "领料完成" : "待仓库处理") : (active ? "请领中" : restriction));
            row.put("已停请",stop);
            row.put("请领待办",pending);
            row.put("请领待办单号",doc);
            result.put(line(item.get("pl_xc")),row);
        }
        for (var row : result.values()) {
            row.put("整单总行数",rows.size());
            row.put("整单已完成行数",done);
        }
        return result;
    }
}
