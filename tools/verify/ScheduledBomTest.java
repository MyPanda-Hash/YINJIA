package com.yinjia.mes.service;

import com.yinjia.mes.controller.ScheduledBomController;
import java.math.BigDecimal;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;

/** 离线回归。类路径含 backend/target/classes 和后端依赖，不连接账套。 */
public class ScheduledBomTest {
    private static int checks;
    private static void check(boolean pass, String msg) {
        if (!pass) throw new AssertionError(msg);
        checks++;
    }
    private static void blocked(Runnable call) {
        try {
            call.run();
            throw new AssertionError("应拒绝");
        } catch (AccessDeniedException | IllegalArgumentException expected) { checks++; }
    }
    private static Map<String,Object> line(long id, String no, int qty, String workshop) {
        return Map.ofEntries(Map.entry("行id",id), Map.entry("加工单号",no), Map.entry("工单行号",1),
                Map.entry("批次号","B"+id), Map.entry("生产线","L"+id), Map.entry("排产数量",qty),
                Map.entry("生产车间",workshop), Map.entry("生产状态",id==2?"完工":"在产"),
                Map.entry("产品编号","P"+id), Map.entry("品名","滤芯"), Map.entry("预开工日","2026-12-0"+id),
                Map.entry("本线排产数量",999), Map.entry("需求数量",222), Map.entry("入库数量",1));
    }
    private static class Board extends ScheduleBoardService {
        Board() { super(null); }
        @Override public String workshopOf(String login) { return "planner".equals(login) ? "一车间" : null; }
        @Override public List<Map<String,Object>> today(String mode, String keyword, String workshop) {
            if (!"all".equals(mode)) throw new AssertionError("应读全部未结案的已排产");
            return List.of(line(1,"GD-甲",100,"一车间"), line(1,"GD-甲",100,"一车间"),
                    line(2,"GD-乙",50,"一车间"), line(3,"GD-乙",2,"一车间"),
                    line(4,"GD-丙",5,"一车间"), line(5,"GD-丁",0,"一车间"), line(6,"GD-戊",5,"二车间"))
                .stream().filter(r->workshop==null || workshop.equals(r.get("生产车间")))
                .filter(r->r.get("加工单号").toString().contains(keyword)).toList();
        }
    }

    private static Map<String,Object> child(String code, String unit, double per) {
        return Map.of("子件编码",code,"计量单位",unit,"标准用量",per,"损耗量",0.05);
    }
    private static class Assembly extends WorkOrderBomService {
        Assembly() { super(null); }
        @Override public Map<Long,Bom> ofRows(Map<Long,String> products) {
            var data = new HashMap<Long,Bom>();
            data.put(1L,new Bom("临时工单","","","",List.of(child("A","kg",0.2),child("B","个",1),
                    child("X**TB","支",2),child("Y**tb","支",1),child("Z**TB","支",1))));
            data.put(2L,new Bom("标准BOM","ASM02","V2","",List.of(child("a","克",150),child("A","g",250))));
            data.put(3L,new Bom("标准BOM","ASM03","V1","",List.of(child("A","件",2),child("C","",3),child("D","吨",0))));
            data.put(4L,new Bom("","","","",List.of()));
            data.put(6L,new Bom("标准BOM","ASM06","V1","",List.of(child("A","吨",0.001))));
            data.keySet().retainAll(products.keySet());
            return data;
        }
    }
    private static class Mix extends MixBomService {
        Mix() { super(null); }
        @Override public Map<Long,Double> formingFactors(Collection<Long> ids) { return Map.of(); }
        @Override public Map<String,Doc> ofProducts(Collection<String> codes) {
            var recipes = new HashMap<String,Doc>();
            for (String code : codes) {
                if (code.startsWith("Z")) continue;
                var powder = new HashMap<String,Object>(Map.of("物料编号","0001","单位","毫克","标准用量",1000));
                powder.put("允许误差百分比", code.startsWith("X") ? 0d : null);
                String type = code.startsWith("X") ? "烧结工艺清单" : "X烧结工艺清单";
                recipes.put(code,new Doc("MIX01",code,"",type,"","V1",List.of(
                        Map.of("物料编号","A","单位","公斤","标准用量",0.1,"超额数量","3","允许误差百分比",3d),
                        powder)));
            }
            return recipes;
        }
    }

    private static void checkForming() {
        var board = new Board() {
            @Override public List<Map<String,Object>> today(String mode, String keyword, String workshop) {
                return List.of(line(1,"GD-甲",101,workshop), line(1,"GD-甲",101,workshop), line(2,"GD-乙",51,workshop));
            }
        };
        var assembly = new Assembly() {
            @Override public Map<Long,Bom> ofRows(Map<Long,String> products) {
                var boms = super.ofRows(products);
                boms.put(2L, boms.get(1L));
                return boms;
            }
        };
        var mix = new Mix() {
            int calls;
            @Override public Map<Long,Double> formingFactors(Collection<Long> ids) {
                calls++;
                check(ids.size()==2 && ids.containsAll(List.of(1L,2L)), "按工单行去重后批量取成型换算率");
                return Map.of(1L,0.5, 2L,0.25);
            }
        };
        var data = new ScheduledBomService(board, assembly, mix, null).query("planner", Map.of());
        check(mix.calls==1, "混料汇总不应按工单或物料逐条查询成型换算率");
        // 普通烧结 51 + 13 根，X 烧结沿用 101 + 51 支，组装子件照原单耗计算。
        group(data, "组装子件", "X**TB", "支", "304");
        group(data, "混料原料", "A", "kg", "21.6");
        var powder = group(data, "混料原料", "0001", "kg", "0.064");
        var detail = rows(powder, "明细").getFirst();
        check(detail.get("排产数量").equals(101) && ((BigDecimal)detail.get("半成品单耗")).intValueExact()==2,
                "折算后仍须保留原排产数和组装半成品单耗");
    }
    @SuppressWarnings("unchecked")
    private static List<Map<String,Object>> rows(Map<String,Object> data, String key) {
        return (List<Map<String,Object>>) data.get(key);
    }
    private static Map<String,Object> group(Map<String,Object> data, String kind, String code, String unit, String expected) {
        var match = rows(data,"汇总").stream().filter(g -> kind.equals(g.get("类别")) && code.equals(g.get("物料编码"))
                && unit.equals(g.get("单位"))).toList();
        check(match.size()==1,"分组应唯一 "+kind+code+unit);
        var g = match.getFirst();
        BigDecimal total = (BigDecimal) g.get("总计划用量");
        check(total.compareTo(new BigDecimal(expected))==0, "期望 "+expected+" 实为 "+total);
        check(total.compareTo(rows(g,"明细").stream().map(r -> (BigDecimal) r.get("行需求"))
                .reduce(BigDecimal.ZERO,BigDecimal::add))==0, "明细和汇总不一致");
        return g;
    }

    private static class Access extends PanelPermissionService {
        Set<String> grants = new HashSet<>();
        Access() { super(null,null); }
        @Override public void requirePanelView(String code) { requireAnyPerm(code,"可见","view"); }
        @Override public void requireAnyPerm(String code,String label,String... words) {
            if (!"WO_BOM_SHEET".equals(code) || Arrays.stream(words).noneMatch(grants::contains))
                throw new AccessDeniedException(label);
        }
    }

    private static void checkBatch() {
        var db = new JdbcTemplate() {
            int calls = 0;
            @Override public List<Map<String,Object>> queryForList(String sql, Object... args) {
                calls++;
                if (args.length > 400 || sql.contains("{keys}")) throw new AssertionError("参数分块失败");
                var records = new ArrayList<Map<String,Object>>();
                for (var arg : args) {
                    String code = arg.toString();
                    if (sql.contains("dbo.wo_bom")) {
                        if (!code.equals("1")) continue;
                        records.add(new HashMap<>(Map.of("requestKey",code,"子件编码","临时子件")));
                    } else {
                        if (code.equals("P1")) throw new AssertionError("临时 BOM 不应再查询标准 BOM");
                        records.add(new HashMap<>(Map.of("requestKey",code,"单据编号","ASM"+code,"版本号","V2")));
                    }
                }
                return records;
            }
        };
        var orders = new LinkedHashMap<Long,String>();
        for (long id = 1; id <= 405; id++) orders.put(id,"P"+id);
        orders.put(406L,"P2");
        var result = new WorkOrderBomService(db).ofRows(orders);
        check(db.calls == 4, "未按 400 分块");
        check(result.size() == 406 && result.get(1L).temporary(), "临时 BOM 优先");
        check("ASMP405".equals(result.get(405L).docNo()), "第二批标准清单丢失");
        check(result.get(406L).equals(result.get(2L)), "同产品清单应复用");
    }

    private static class StockDb extends JdbcTemplate {
        int calls;
        @Override public List<Map<String,Object>> queryForList(String sql, Object... args) {
            check(sql.contains("SUM(k.yl)") && sql.contains("k.asp_cancel") && !sql.contains("k.yl >"),
                    "所有未作废结存均参与合计");
            check(new HashSet<>(Arrays.asList(args)).size() == args.length, "重复用料只查一次");
            calls++;
            var records = new ArrayList<Map<String,Object>>();
            for (var code : args) {
                var qty = code.equals("A") ? new BigDecimal("-2.5001") : BigDecimal.ZERO;
                records.add(new HashMap<>(Map.of("requestKey",code,"当前库存",qty,"库存单位","g")));
            }
            return records;
        }
    }

    public static void main(String[] args) {
        var db = new StockDb();
        var service = new ScheduledBomService(new Board(), new Assembly(), new Mix(), db);
        var data = service.query("planner",Map.of());
        check(data.get("工单行数").equals(5),"工单行应去重，分批保留，排除其他车间");
        var a = group(data,"组装子件","A","kg","40");
        check(a.get("来源工单行数").equals(2) && rows(a,"明细").size()==3,"同一工单不同子件行不能漏算");
        check(rows(a,"明细").getFirst().get("损耗量").equals(0.05),"损耗单列");
        group(data,"组装子件","B","个","100");
        group(data,"组装子件","A","件","4");
        group(data,"混料原料","A","kg","30");
        group(data,"混料原料","0001","kg","0.2");
        var issues = rows(data,"异常");
        check(issues.size()==6 && issues.stream().noneMatch(i->i.containsKey("行需求")),"异常行不可计为零");
        check(issues.stream().anyMatch(i->"Y**tb".equals(i.get("半成品编码"))
                && "0001".equals(i.get("物料编码")) && MixBomService.INVALID_TOLERANCE.equals(i.get("异常原因"))),
                "误差异常应仅定位到对应半成品的物料行");
        check(issues.stream().anyMatch(i->"Z**TB".equals(i.get("半成品编码"))),"缺混料应留半成品来源");
        check(((Collection<?>)data.get("车间列表")).size()==1,"下拉范围越权");
        group(service.query("admin",Map.of()),"组装子件","A","kg","45");
        group(service.query("planner",Map.of("关键字","甲 p1 滤芯")),"组装子件","A","kg","20");
        check(service.query("planner",Map.of("生产车间","二车间")).get("工单行数").equals(0),"传入车间不得扩大可见范围");
        var filter = Map.<String,Object>of("生产线","L2","生产状态","完工","关键字","GD-乙 b2",
                "开始日期","2026-12-02","结束日期","2026-12-02");
        check(service.query("planner",filter).get("工单行数").equals(1), "筛选及首尾日边界");
        blocked(()->service.query("",Map.of()));
        blocked(()->service.query("planner",Map.of("开始日期","2026-12-31","结束日期","2026-12-01")));
        blocked(()->service.query("planner",Map.of("开始日期","2026-02-30")));
        var perm = new Access();
        var api = new ScheduledBomController(service,perm);
        var request = new ScheduledBomController.StockRequest(1, "GD-甲");
        blocked(()->api.stock(()->"planner", request));
        blocked(()->api.query(()->"planner",filter));
        perm.grants.add("view");
        blocked(()->api.stock(()->"planner", request));
        blocked(()->api.query(()->"planner",filter));
        perm.grants.add("query");
        blocked(()->service.currentStock("planner",6,"GD-戊"));
        blocked(()->service.currentStock("planner",1,"GD-乙"));
        blocked(()->service.currentStock("",1,"GD-甲"));
        check(db.calls==0, "未展开或未授权不查库存");
        var stock = api.stock(()->"planner",request).getData();
        check(stock.size()==6 && stock.containsKey("0001") && db.calls==1,"组装与混料批量查库存");
        check(stock.get("A").equals(Map.of("库存单位","g","当前库存",new BigDecimal("-2.5001"))),"保留库存原单位及负数");
        check(BigDecimal.ZERO.equals(stock.get("B").get("当前库存")), "真实零库存");
        api.stock(()->"planner",request);
        check(db.calls==2, "再次展开重新查询");
        var result = api.query(()->"planner",filter).getData();
        blocked(()->api.export(()->"planner",filter));
        perm.grants.add("export");
        check(result.equals(api.export(()->"planner",filter).getData()), "导出与查询口径不一致");
        perm.grants.remove("query");
        blocked(()->api.export(()->"planner",filter));
        check(Arrays.stream(PagePanelRegistry.byCode("WO_BOM_SHEET").actions()).anyMatch(pair->pair[0].equals("export")),
                "权限页未提供导出授权");
        checkBatch();
        checkForming();
        System.out.println("[PASS] ScheduledBomTest "+checks+" checks");
    }
}
