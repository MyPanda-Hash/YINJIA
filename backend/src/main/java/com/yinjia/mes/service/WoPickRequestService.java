package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;

import java.util.*;
import java.util.stream.Collectors;

/** 车间不再新增申请和仓库已办结是两个条件。只读取实际发生的单据，不用 BOM 差额推断意图。 */
public final class WoPickRequestService {
    private WoPickRequestService() {}

    public static final String LATEST = """
             OUTER APPLY (SELECT TOP 1 l.id,l.停止请领,l.asp_user1,l.asp_time1
                          FROM dbo.wo_pick_request_log l
                          WHERE l.工单行id=p.id AND l.asp_cancel=N'N' ORDER BY l.id DESC) r
            """;

    private static final String SQL = """
            SELECT p.id,p.pl_no,p.pl_xc,p.dm,p.pl_sl,p.scx,%s AS 限制,
                   r.id AS 操作id,r.停止请领,r.asp_user1,CONVERT(varchar(19),r.asp_time1,120) AS 操作时间,
                   a.请领单, o.单据编号 AS 领料单, t.单据编号 AS 退料单,
                   (SELECT MAX(d.id) FROM dbo.wo_pick_doc d WHERE d.工单号=p.pl_no AND d.工单行号=p.pl_xc) AS 最新申请
            FROM dbo.plang p %s
            OUTER APPLY (SELECT TOP 1 COALESCE(NULLIF(d.领料单号,N''),CONVERT(nvarchar(30),d.id)) AS 请领单
                         FROM dbo.wo_pick_doc d WHERE d.工单号=p.pl_no AND d.工单行号=p.pl_xc
                         AND d.状态=N'未完成' AND ISNULL(d.asp_cancel,'N')<>'Y' ORDER BY d.id) a
            OUTER APPLY (%s) o
            OUTER APPLY (%s) t
            WHERE ISNULL(p.asp_cancel,'N')<>'Y' AND p.pl_no IN (
            """.formatted(ProductionOrderGuard.restrictionSql(),LATEST,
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
        // 同一工单各行共用版本，防止在旧列表上把新追加的行一起结束。
        String version = WoPickDemandService.revision(rows);
        var result = new LinkedHashMap<Integer,Map<String,Object>>();
        int stopped = 0, done = 0, available = 0;
        for (var item : rows) {
            String restriction = text(item,"限制");
            boolean explicit = Boolean.TRUE.equals(item.get("停止请领"));
            boolean stop = explicit || "已结案".equals(restriction);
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
            if (stop) stopped++;
            if (stop && pending.isEmpty()) done++;
            if (!stop && active) available++;
            Map<String,Object> row = new LinkedHashMap<>();
            row.put("请领状态",stop ? (pending.isEmpty() ? "领料完成" : "待仓库处理") : (active ? "请领中" : restriction));
            row.put("已停请",stop);
            row.put("请领可变更",active);
            row.put("请领待办",pending);
            row.put("请领待办单号",doc);
            row.put("请领版本",version);
            row.put("请领确认人",explicit ? text(item,"asp_user1") : "");
            row.put("请领确认时间",explicit ? text(item,"操作时间") : "");
            result.put(line(item.get("pl_xc")),row);
        }
        for (var row : result.values()) {
            row.put("整单总行数",rows.size());
            row.put("整单已停请行数",stopped);
            row.put("整单可停请行数",available);
            row.put("整单已完成行数",done);
            if (result.size()!=rows.size()) row.put("请领可变更",false);
        }
        return result;
    }

    /** 同一事务先锁工单再复核。恢复只对所选行生效，整单结束不会改写已结束的行。 */
    public static Map<String,Object> change(JdbcTemplate db, Map<String,Object> body, String user) {
        String no = text(body,"woNo");
        int selected = line(body.get("line"));
        if (no.isEmpty() || selected<=0 || !(body.get("停止") instanceof Boolean stop)
                || !(body.get("整单") instanceof Boolean whole) || (whole && !stop))
            throw new IllegalArgumentException("请核对工单和请领操作范围");
        var locked = db.queryForList("SELECT id FROM dbo.plang WITH (UPDLOCK,HOLDLOCK)"
                + " WHERE pl_no=? AND ISNULL(asp_cancel,'N')<>'Y' ORDER BY id",Integer.class,no);
        var items = load(db,List.of(no));
        var states = describe(items);
        var target = states.get(selected);
        if (target==null || states.size()!=items.size() || locked.size()!=items.size())
            throw new IllegalStateException("工单行不存在或不唯一，请刷新后重试");
        if (!text(body,"请领版本").equals(target.get("请领版本")) || Objects.equals(stop,target.get("已停请")))
            throw new IllegalStateException("工单请领进度已变化，请刷新后重试");
        var changes = new ArrayList<Object[]>();
        for (var item : items) {
            int current = line(item.get("pl_xc"));
            if (current!=selected && !whole) continue;
            var state = states.get(current);
            if (stop && Boolean.TRUE.equals(state.get("已停请"))) continue;
            if (current<=0 || !Boolean.TRUE.equals(state.get("请领可变更")))
                throw new IllegalStateException("工单第 " + current + " 行" + text(item,"限制") + "，不能变更请领状态");
            changes.add(new Object[]{item.get("id"),text(item,"pl_no"),current,stop,user});
        }
        db.batchUpdate("INSERT INTO dbo.wo_pick_request_log(工单行id,工单号,工单行号,停止请领,asp_user1,asp_time1)"
                + " VALUES(?,?,?,?,?,SYSDATETIME())",changes);
        return Map.of("变更行数",changes.size());
    }
}
