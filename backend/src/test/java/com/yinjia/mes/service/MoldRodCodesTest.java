package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;

import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.stream.IntStream;

/** 离线运行 main，验证唯一归属、历史编号、开发状态及批量查询边界。 */
public final class MoldRodCodesTest {
    private static final String PANEL = "RD_MOLD_PROC";
    private static final String PRODUCT = "B-46-22-3";
    private static final String ROD = "B-46-22tb";

    static final class Db extends JdbcTemplate {
        int batches;

        @Override public <T> List<T> queryForList(String sql, Class<T> type, Object... args) {
            check(sql.contains("DISTINCT TOP (2)") && sql.contains("WHERE rod=?"));
            return switch (args[0].toString()) {
                case "X-tb" -> List.of(type.cast(PRODUCT));
                case "Y-tb" -> List.of(type.cast(PRODUCT), type.cast("B"));
                default -> List.of();
            };
        }

        @Override public List<Map<String,Object>> queryForList(String sql, Object... args) {
            check(sql.chars().filter(c -> c == '?').count() == args.length && args.length < 2100);
            if (sql.contains("WITH rods AS")) {
                batches++;
                if (sql.contains("SELECT DISTINCT rod, product"))
                    return List.of(Map.of("rod", ROD, "ownerCode", PRODUCT),
                            Map.of("rod", "Y-tb", "ownerCode", PRODUCT), Map.of("rod", "Y-tb", "ownerCode", "B"));
                check(sql.contains("COUNT(DISTINCT product)=1") && sql.contains("GROUP BY rod"));
                return List.of(Map.of("rod", ROD, "ownerCode", PRODUCT),
                        Map.of("rod", "X-tb", "ownerCode", PRODUCT), Map.of("rod", "Y-tb"));
            }
            if (sql.contains("FROM dbo.rd_mold_proc_head")) {
                check(Arrays.asList(args).contains(ROD));
                return List.of(Map.of("单据编号","MOLD-1","产品编号",ROD,"采用顺序",2));
            }
            if (sql.contains("FROM rd_dev_task")) return List.of(Map.of("产品编号", PRODUCT));
            if (sql.contains("FROM rd_prod_info_head")) return List.of();
            check(sql.contains("FROM rd_mold_proc_head") && PANEL.equals(args[0]));
            return Arrays.asList(args).contains(ROD)
                    ? List.of(Map.of("arc", "Y", "no", "MOLD-1")) : List.of();
        }
    }

    private static void check(boolean ok) {
        if (!ok) throw new AssertionError();
    }

    public static void main(String[] args) {
        var db = new Db();
        check(PRODUCT.equals(MoldRodCodes.sourceProduct(db, "X-tb")));
        check(MoldRodCodes.sourceProduct(db, "Y-tb").isEmpty());
        check("old".equals(MoldRodCodes.sourceProduct(db, "old-tb")));
        var dev = new DevTaskService(db, null);
        check(dev.moldAssignments("Y-tb").isEmpty());
        var map = MoldRodCodes.forProducts(db, List.of("X", "Y", "old", PRODUCT));
        check(db.batches == 1);
        check(map.get("X").equals(List.of("X")) && map.get("Y").equals(List.of("Y")));
        check(map.get("old").equals(List.of("old", "old-tb")));
        check(map.get(PRODUCT).equals(List.of(ROD, "X-tb", PRODUCT, PRODUCT + "-tb")));
        var work = MoldRodCodes.forWorkOrders(db, List.of(PRODUCT, "B", "Y", "Y-tb"));
        check(work.get(PRODUCT).containsAll(List.of(ROD, "Y-tb")) && work.get("B").contains("Y-tb"));
        check(!work.get("Y").contains("Y-tb") && work.get("Y-tb").contains("Y-tb"));
        var page = MoldInspectionSource.loadPage(db, List.of(PRODUCT, "other"));
        var mold = MoldInspectionSource.choose(page, PRODUCT, "MOLD-1").selected();
        check("MOLD-1".equals(mold.number()) && ROD.equals(mold.patrol(PRODUCT).get("编号1")));
        check(MoldInspectionSource.choose(page, "other", "MOLD-1").selected().number().isEmpty());
        check(!MoldRodCodes.multipleRods(java.util.stream.Stream.of("OLD", "old-tb")));
        var other = new MoldStandards(Map.of("单据编号", "MOLD-2", "产品编号", "Y-tb", "采用顺序", 1));
        var choices = Map.of(PRODUCT, List.of(mold, other));
        check(MoldInspectionSource.choose(choices, PRODUCT, "").selected().number().isEmpty());
        check(MoldInspectionSource.choose(choices, PRODUCT, "MOLD-2").selected().equals(other));
        check("MOLD-1".equals(dev.docNoOf(PRODUCT, PANEL)));
        check(DevTaskService.STATUS_DONE.equals(dev.statusOf(PRODUCT, PANEL)));
        check("已开发".equals(dev.pendingDocsFor(PANEL, "tester").getFirst().get("状态")));
        check("".equals(dev.docNoOf("X", PANEL)));
        db.batches = 0;
        var keys = IntStream.range(0, 1201).mapToObj(i -> "P" + i).toList();
        check(MoldRodCodes.forProducts(db, keys).size() == keys.size() && db.batches == 3);
        System.out.println("MoldRodCodesTest PASS");
    }
}
