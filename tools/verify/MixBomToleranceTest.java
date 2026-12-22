package com.yinjia.mes.service;

import com.yinjia.mes.controller.MobilePickController;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;

/** 只用内存配方检查单支净用量、领料映射、误差和工单纸面，不连接账套。 */
public class MixBomToleranceTest {
    private static int checks;
    private static void check(boolean ok, Object details) {
        if (!ok) throw new AssertionError(details);
        checks++;
    }

    private static class RecipeDb extends JdbcTemplate {
        String first = "3%";
        String second = "3";
        boolean hasColumn = true;
        String sinter = "";

        @Override public <T> T queryForObject(String sql, Class<T> type) {
            check(sql.contains("sys.columns"), sql);
            return type.cast(hasColumn ? 1 : 0);
        }

        @Override public List<Map<String,Object>> queryForList(String sql, Object... args) {
            if (sql.contains("CROSS APPLY")) {
                return List.of(new HashMap<>(Map.of("requestKey", args[0], "no", "M1", "prod", "X", "ver", "V1", "stype", sinter)));
            }
            if (sql.contains("JOIN dbo.bs_route")) {
                check("烧结工艺清单".equals(sinter) && "101".equals(args[0]), sql);
                return List.of(new HashMap<>(Map.of("requestKey", 101L, "factor", 0.5)));
            }
            check(sql.contains("JOIN dbo.bs_mix_bom") && sql.contains("b.[超额数量]") == hasColumn, sql);
            return List.of(row("HP-08", "25.58", "g", first), row("KG", "25.58", "kg", second),
                    row("T", "25.58", "吨", first), row("MG", "0.000001", "毫克", first),
                    row("FINE", "120.491444", "公斤", first));
        }

        private Map<String,Object> row(String code, String grams, String unit, String tolerance) {
            var row = new HashMap<String,Object>(Map.of("requestKey", "M1", "code", code, "invUnit", unit,
                    "content", grams, "ratio", "12.05%"));
            row.put("overage", hasColumn ? tolerance : null);
            return row;
        }
    }

    private static WoBomSheetService sheet(MixBomService mix) {
        var asm = new WorkOrderBomService(null) {
            @Override public Bom ofRow(Object id, String code) {
                return new Bom("标准BOM", "ASM", "1", "", List.of(
                        Map.of("子件行id", 11, "子件编码", "X**TB", "标准用量", 1)));
            }
        };
        return new WoBomSheetService(null, asm, mix) {
            @Override public List<Line> lines(String no, int num) {
                return List.of(new Line(101, no, num, "P", "F", "", 20015));
            }
        };
    }

    private static Map<?,?> row(Map<?,?> data, String key, int index) {
        return (Map<?,?>) ((List<?>) data.get(key)).get(index);
    }

    private static void checkTolerance() {
        check(MixBomService.tolerancePercent(null) == 3d, "null");
        check(MixBomService.tolerancePercent(" ") == 3d, "空格");
        check(MixBomService.tolerancePercent("0") == 0d, "零误差");
        check(MixBomService.tolerancePercent(" 2.50 ％ ") == 2.5d, "全角");
        check(MixBomService.tolerancePercent("100%") == 100d, "上限");
        for (Object value : List.of("-1", "100.0001", "3%%", "1,2", "abc", "1/3", "%", Double.NaN, Double.POSITIVE_INFINITY)) {
            try {
                MixBomService.tolerancePercent(value);
                throw new AssertionError(value);
            } catch (IllegalArgumentException expected) {
                check(expected.getMessage().equals(MixBomService.INVALID_TOLERANCE), value);
            }
        }
    }

    public static void main(String[] args) throws Exception {
        checkTolerance();
        var db = new RecipeDb();
        var mix = new MixBomService(db);
        var lines = mix.of("X").lines();
        var hp = lines.getFirst();
        check(hp.get("超额数量").equals("3%") && hp.get("允许误差百分比").equals(3d), hp);
        check(hp.get("添加比例").equals("12.05%"), hp);
        check(hp.get("单支含量g").equals(25.58) && hp.get("单支需求g").equals(25.58), hp);
        check(lines.get(2).get("标准用量").equals(0.00002558), lines.get(2));
        check(lines.get(3).get("标准用量").equals(0.001), lines.get(3));
        check(lines.get(4).get("标准用量").equals(0.120491444), lines.get(4));
        var convert = MobilePickController.class.getDeclaredMethod("mixToPickLines", List.class);
        convert.setAccessible(true);
        var pick = (List<?>) convert.invoke(null, lines);
        double grams = (Double) ((Map<?,?>) pick.getFirst()).get("用量");
        double kilos = (Double) ((Map<?,?>) pick.get(1)).get("用量");
        check(MixBomService.netRequirement(grams, 20015) == 511983.7, grams);
        check(MixBomService.netRequirement(kilos, 20015) == 511.9837, kilos);
        check(MixBomService.netRequirement(0.00015, 3) == 0.0005, "先乘后取整");

        var svc = sheet(mix);
        var preview = svc.preview("WO", 1, 101, "混料", "");
        check("".equals(preview.get("超额数量")), preview);
        check(!preview.toString().contains("误差") && !preview.toString().contains("±"), preview);
        check("12.05%".equals(row(preview, "明细", 0).get("添加比例")), preview);
        check("511983.7".equals(row(preview, "明细", 0).get("应配量")), preview);
        check("511.9837".equals(row(preview, "明细", 1).get("应配量")), preview);
        check("0.00002558".equals(row(preview, "明细", 2).get("标准用量")), preview);
        db.second = "0";
        var different = svc.preview("WO", 1, 101, "混料", "");
        check(different.equals(preview), different);
        var printed = svc.forPrint("WO", 1, 101, "混料", "", preview.get("预览标识").toString());
        check(printed.equals(preview), printed);
        check(((List<?>) ((Map<?,?>) printed.get("纸面")).get("列")).size() == 8, printed);

        db.sinter = "烧结工艺清单";
        var formed = svc.preview("WO", 1, 101, "混料", "");
        check(formed.get("需求基数").equals(10008d), formed);
        check("256.0046".equals(row(formed, "明细", 1).get("应配量")), formed);
        check(svc.forPrint("WO", 1, 101, "混料", "", formed.get("预览标识").toString()).equals(formed), formed);
        db.sinter = "X烧结工艺清单";
        var xs = svc.preview("WO", 1, 101, "混料", "");
        check(xs.get("需求基数").equals(20015d) && "511.9837".equals(row(xs, "明细", 1).get("应配量")), xs);

        db.second = "无效";
        var bulk = mix.ofProducts(List.of("X")).get("X").lines();
        check(bulk.getFirst().get("允许误差百分比").equals(3d) && bulk.get(1).get("允许误差百分比") == null, bulk);
        var blocked = svc.preview("WO", 1, 101, "混料", "");
        check(Boolean.FALSE.equals(blocked.get("可打印")) && blocked.get("提示").toString().contains("KG"), blocked);
        check(!blocked.get("提示").toString().contains("%"), blocked);
        try {
            mix.linesOf("M1");
            throw new AssertionError("错误配置不可用于单张领料");
        } catch (IllegalStateException expected) {
            check(expected.getMessage().contains("KG") && expected.getMessage().contains("M1"), expected);
        }
        db.hasColumn = false;
        var legacy = new MixBomService(db).of("X").lines().get(1);
        check(legacy.get("允许误差百分比").equals(3d) && legacy.get("标准用量").equals(0.02558), legacy);
        System.out.println("[PASS] MixBomToleranceTest " + checks + " checks");
    }
}
