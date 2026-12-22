package com.yinjia.mes.service;

import com.yinjia.mes.controller.MobilePickController;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;

/** 离线检查同一工单行的扫码、替代、分锅和新开混料领料单均使用服务返回的成型支数。 */
public class MixDemandFlowTest {
    private static void check(boolean ok, Object details) {
        if (!ok) throw new AssertionError(details);
    }

    private static class Db extends JdbcTemplate {
        final List<Double> issues = new ArrayList<>();
        String restriction = "";

        @Override public List<Map<String,Object>> queryForList(String sql, Object... args) {
            if (sql.contains("JOIN dbo.bs_route")) {
                check(sql.contains("r.工序名称=N'成型'") && args.length == 1 && "310".equals(args[0]), sql);
                return List.of(new java.util.HashMap<>(Map.of("requestKey", 310L, "factor", 0.5)));
            }
            if (sql.contains("FROM dbo.plang")) {
                check(args[0].equals("GD") && args[1].equals(3), sql);
                if (sql.contains("AS 生产限制")) return List.of(Map.of("生产限制", restriction));
                return sql.contains("AS 行id")
                        ? List.of(Map.of("行id", 310, "工单号", "GD", "工单行号", 3, "排产数量", 1000, "生产线", "成型1", "物料编码", "A"))
                        : List.of(Map.of("id", 310, "pl_no", "GD", "pl_xc", 3, "pl_sl", 1000, "scx", "成型1", "dm", "A"));
            }
            if (sql.equals(MixScanService.DONE_QTY_SQL)) return List.of(Map.of("code", "M", "q", 2.06));
            return List.of();
        }

        @Override public <T> T queryForObject(String sql, Class<T> type, Object... args) {
            check(sql.contains("MAX(d.锅次)"), sql);
            return type.cast(1);
        }

        @Override public <T> List<T> queryForList(String sql, Class<T> type) { return List.of(); }
        @Override public <T> List<T> queryForList(String sql, Class<T> type, Object... args) { return List.of(); }

        @Override public int update(String sql, Object... args) {
            check(sql.contains("INSERT INTO dbo.wo_pick_line") && args[2].equals("M"), sql);
            issues.add((Double) args[6]);
            check(args[7].equals(0d), "实领未清零");
            return 1;
        }
    }

    private static class Recipe extends MixBomService {
        final List<Double> usages = new ArrayList<>();
        Recipe(Db db) { super(db); }
        @Override public Doc of(String product) {
            check(product.equals("A") || product.equals("A**TB"), product);
            return new Doc("MX", "A", "", "烧结工艺清单", "S", "1", List.of(
                    Map.of("物料编号", "M", "标准用量", 0.02558, "允许误差百分比", 3, "单位", "kg")));
        }
        @Override public double demandBase(long id, Doc doc, double plan, double usage) {
            check(id == 310 && plan == 1000 && doc.docNo().equals("MX"), id);
            usages.add(usage);
            return super.demandBase(id, doc, plan, usage);
        }
    }

    private static MobilePickController pick(Db db, Recipe recipe) {
        var permissions = new PanelPermissionService(null, null) {
            @Override public void requirePanelView(String code) {}
            @Override public void requireAnyPerm(String code, String label, String... words) {}
        };
        var docs = new WoPickDocService(db) {
            @Override public boolean tableReady() { return true; }
            @Override public PickDoc findActive(String wo, int line, String kind) { return null; }
            @Override public long insert(String wo, int line, String product, String name, String out, String back,
                                         int items, String user, String kind, int batch, Double qty, String no, String ver) {
                check(KIND_MIX.equals(kind) && items == 1 && no.equals("MX"), kind);
                return 902;
            }
        };
        var numbers = new FormNoService(db, null) {
            @Override public String next(String prefix, String user) { return "LL1"; }
        };
        var assembly = new WorkOrderBomService(db) {
            @Override public Bom ofRow(Object id, String product) {
                return new Bom("标准BOM", "AS", "1", "", List.of(
                        Map.of("子件编码", "A**TB", "标准用量", 0.5, "计量单位", "支")));
            }
        };
        return new MobilePickController(db, docs, null, permissions, numbers, assembly, recipe,
                null, null, null, null, null, null, null);
    }

    public static void main(String[] args) {
        var db = new Db();
        var recipe = new Recipe(db);
        var substitutes = new MaterialSubstituteService(db) {
            @Override public Map<String,List<Map<String,Object>>> options(String product, Collection<String> originals) {
                return Map.of("M", List.of(Map.of("物料编号", "B", "规则ID", 9L)));
            }
        };
        var scan = new MixScanService(db, recipe, substitutes);
        var task = scan.taskOf("GD", 3, 7);
        check(task.get("排产数量").equals(1000d) && task.get("整单应投合计").equals(12.79d), task);
        check(task.get("剩余应投合计").equals(10.73d) && task.get("本批混料重量").equals(7d), task);
        var hit = scan.scanMaterial("GD", 3, "B", 0, "L", "M");
        check(hit.get("原物料编号").equals("M") && hit.get("替代规则ID").equals(9L), hit);
        check(hit.get("整单应投").equals(12.79d) && hit.get("本批应投").equals(10.73d), hit);
        var controller = pick(db, recipe);
        var body = Map.<String,Object>of("打印", false, "items", List.of(Map.of("woNo", "GD", "line", 3, "kind", "混料")));
        for (var reason : List.of("未排产", "已结案")) {
            db.restriction = reason;
            var rejected = controller.createBatch(body).getData();
            check(rejected.get("失败数").equals(1) && rejected.get("失败").toString().contains(reason)
                    && db.issues.isEmpty(), rejected);
        }
        db.restriction = "";
        var batch = controller.createBatch(body).getData();
        check(batch.get("成功数").equals(1) && db.issues.equals(List.of(12.79d)), batch);
        check(recipe.usages.equals(List.of(1d, 1d, 0.5d)), recipe.usages);
        System.out.println("[PASS] MixDemandFlowTest");
    }
}
