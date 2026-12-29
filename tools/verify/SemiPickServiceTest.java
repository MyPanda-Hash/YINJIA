package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.*;

/** 离线复现半成品领走、同件重试、扫码后撤回重称与跨批次误认。 */
public class SemiPickServiceTest {
    private static void check(boolean ok, String context) {
        if (!ok) throw new AssertionError(context);
    }

    private static void reject(Runnable fn) {
        try {
            fn.run();
            throw new AssertionError("失效、冲突或不匹配的标签应拒绝");
        } catch (IllegalArgumentException | IllegalStateException expected) {
            check(expected.getMessage().contains("该件") || expected.getMessage().contains("同一件"),
                    expected.getMessage());
        }
    }

    private static final class Db extends JdbcTemplate {
        final Map<Long,Map<String,Object>> pieces = new LinkedHashMap<>();
        final Set<Long> taken = new HashSet<>(), canceled = new HashSet<>();
        final List<Object[]> writes = new ArrayList<>();
        boolean race;

        void add(long id, String batch, String weight) {
            pieces.put(id, Map.of("id", id, "产品编码", "A", "批次号", batch,
                    "混料单号", "PL" + id, "工单号", "GD-已结案", "工单行号", 2,
                    "重量", new BigDecimal(weight), "产品名称", "炭棒", "计量单位", "kg"));
        }

        @Override public <T> T queryForObject(String sql, Class<T> type, Object... args) {
            check(sql.contains("wo_semi_pick") && sql.contains("UPDLOCK, HOLDLOCK"), sql);
            return type.cast(writes.size());
        }

        @Override public List<Map<String,Object>> queryForList(String sql, Object... args) {
            if (sql.contains("FROM dbo.bs_inv")) return List.of();
            check(sql.contains("FROM dbo.wo_semi_print"), "不应查询库存或以来源工单限制领用 " + sql);
            boolean byId = sql.contains("AND id=?");
            if (byId) check(sql.contains("UPDLOCK") && sql.contains("asp_cancel") && sql.contains("领料单号"), sql);
            for (var entry : pieces.entrySet()) {
                var id = entry.getKey();
                var row = entry.getValue();
                if (sql.contains("领料单号") && (taken.contains(id) || canceled.contains(id))) continue;
                var qr = row.getOrDefault("二维码内容", "").toString();
                if (sql.contains("COLLATE") && !qr.equals(args[1])) continue;
                if (sql.contains("NOT LIKE") && qr.chars().filter(c -> c == '|').count() >= 3) continue;
                if (byId) {
                    if (!id.equals(args[0])) continue;
                } else {
                    if (!row.get("产品编码").equals(args[0])) continue;
                    if (sql.contains("ISNULL(批次号") && !row.get("批次号").equals(args[1])) continue;
                    if (sql.contains("ROUND(重量") && !row.get("重量").equals(args[args.length-1])) continue;
                }
                return List.of(row);
            }
            return List.of();
        }

        @Override public int update(String sql, Object... args) {
            if (sql.startsWith("UPDATE dbo.wo_semi_print")) {
                check(sql.contains("ISNULL(领料单号") && sql.contains("ISNULL(asp_cancel"), sql);
                return !race && taken.add((Long)args[1]) ? 1 : 0;
            }
            check(sql.startsWith("INSERT INTO dbo.wo_semi_pick"), sql);
            check(args[11] == null || taken.contains(args[11]), "必须先占件再插单");
            writes.add(args);
            return 1;
        }
    }

    public static void main(String[] args) throws Exception {
        check(SemiPickService.class.getMethod("submit", List.class, String.class)
                .isAnnotationPresent(Transactional.class), "整批领用应为单事务");
        var db = new Db();
        db.add(1, "B1", "10.0000");
        db.add(2, "B1", "20.0000");
        db.add(3, "B2", "10.0000");
        var pick = new SemiPickService(db);
        var first = pick.scan("A", "B1", 10, "A|B1|10");
        check(first.get("打印记录id").equals(1L), "匹配第一件");
        reject(() -> pick.submit(List.of(first, first), "仓管"));
        var forged = new HashMap<>(first);
        forged.put("打印记录id", 3L);
        reject(() -> pick.submit(List.of(forged), "仓管"));
        forged.put("打印记录id", 2L);
        reject(() -> pick.submit(List.of(forged), "仓管"));
        forged.put("打印记录id", 0L);
        reject(() -> pick.submit(List.of(forged), "仓管"));
        reject(() -> pick.scan("A", "B1", 10, "A|B2|10"));
        db.race = true;
        reject(() -> pick.submit(List.of(first), "仓管"));
        check(db.writes.isEmpty(), "抢占失败不生成领料记录");
        db.race = false;
        first.put("工单号", "伪造");
        first.put("混料单号", "伪造");
        var result = pick.submit(List.of(first), "仓管");
        var saved = db.writes.getFirst();
        check(result.get("件重合计").equals(10d) && saved[2].equals("PL1")
                && saved[3].equals("GD-已结案") && saved[9].equals("B1"), "取真实来源和重量");
        reject(() -> pick.submit(List.of(first), "同事"));
        reject(() -> pick.scan("A", "B1", 10, "A|B1|10"));
        var stale = pick.scan("A", "B1", 20, "0@A@B1@20");
        db.canceled.add(2L);
        reject(() -> pick.submit(List.of(stale), "仓管"));
        reject(() -> pick.scan("A", "B1", 0, "A|B1"));
        check(db.writes.size() == 1 && !db.taken.contains(3L), "批次领空不借另一批");
        var old = pick.scan("A", "", 0, "A");
        check(old.get("批次号").equals("B2"), "只有编码的旧码带出实际批次");
        var external = pick.scan("外部#", "L", 10, "外部##L#10");
        check(Boolean.FALSE.equals(external.get("匹配")), "无来源件允许独立登记");
        pick.submit(List.of(old, external), "仓管");
        check(db.writes.size() == 3 && db.writes.get(2)[11] == null
                && db.writes.get(2)[13].equals("未匹配半成品打印记录"), "外部标签不能冒用系统件");
        for (long id : List.of(4L,5L)) {
            db.add(id, "BAG", "15.0000");
            var bag = new HashMap<>(db.pieces.get(id));
            bag.put("二维码内容", "A|BAG|15|B1" + id);
            db.pieces.put(id, bag);
        }
        var right = pick.scan("A", "BAG", 15, "A|BAG|15|B15");
        var left = pick.scan("A", "BAG", 15, "A|BAG|15|B14");
        check(right.get("打印记录id").equals(5L) && left.get("打印记录id").equals(4L), "同重反序扫码");
        reject(() -> pick.scan("A", "BAG", 15, "A|BAG|15"));
        reject(() -> pick.scan("A", "OTHER", 15, "A|OTHER|15|B99"));
        var swapped = new HashMap<>(right);
        swapped.put("打印记录id", 4L);
        reject(() -> pick.submit(List.of(swapped), "仓管"));
        check(pick.submit(List.of(right, left), "仓管").get("件重合计").equals(30d), "两袋合计");
        reject(() -> pick.scan("A", "BAG", 15, "A|BAG|15|B15"));
        System.out.println("[PASS] SemiPickServiceTest");
    }
}
