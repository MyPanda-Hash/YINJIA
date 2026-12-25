package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

/** 成型进整、折回成品、历史半根台账和拆日计划的离线回归。 */
public class FormingPlanTest {
    private static int checks;
    private static void eq(Object actual, double expected) {
        if (!(actual instanceof Number n) || Math.abs(n.doubleValue() - expected) > 1e-8)
            throw new AssertionError("期望 " + expected + "，实际 " + actual);
        checks++;
    }

    private static void base(String source, Double factor, double semi, double expected) {
        var doc = new MixBomService.Doc("M1", "A", "", source, "", "", List.of(Map.of("物料编号","M")));
        eq(MixBomService.demandBase(BigDecimal.valueOf(919), BigDecimal.valueOf(semi), doc, factor), expected);
    }

    private static void split(double earlier, double moved, double missing) {
        var db = new JdbcTemplate() {
            double transfer;
            @Override public List<Map<String,Object>> queryForList(String sql, Object... args) {
                return List.of(Map.of("工序","成型","计划日期","2026-12-19","qty",300),
                        Map.of("工序","成型","计划日期","2026-12-18","qty",earlier));
            }
            @Override public <T> T queryForObject(String sql, Class<T> type, Object... args) {
                if (!sql.contains("bs_route")) throw new AssertionError(sql);
                return type.cast(0.5d);
            }
            @Override public int update(String sql, Object... args) {
                if (sql.contains("计划数量 + ?")) transfer += ((Number)args[0]).doubleValue();
                return 1;
            }
        };
        var totals = new WorkOrderDayPlanService(db, null).splitFrom(1,2,"GD",1,919,"R","L","user");
        eq(db.transfer, Math.min(300 + earlier, 460));
        eq(totals.get("已拆数量"), moved);
        eq(totals.get("未拆数量"), missing);
    }

    public static void main(String[] args) {
        eq(FormingPlan.qty("成型", 10000, 0.5), 5000);
        eq(FormingPlan.qty("成型", 919, 0.5), 460);
        eq(FormingPlan.qty("成型", 1, 0.25), 1);
        eq(FormingPlan.qty("成型", 10001, 0.2), 2001);
        eq(FormingPlan.qty("成型", 30000, 0.3334), 10000);
        eq(FormingPlan.qty("成型", 10000, 0.3333), 3334);
        eq(FormingPlan.qty("成型", 51, 0.4), 21);
        eq(FormingPlan.qty("成型", 10000, 0.5001), 5001);
        eq(FormingPlan.qty("成型", 10000, 0.4999), 4999);
        eq(FormingPlan.qty("切炭", 51, 0.5), 25.5);
        eq(FormingPlan.qty("成型", 51, 2), 102);
        eq(FormingPlan.qty("成型", 0, 0.5), 0);
        base("烧结工艺清单", 0.5, 0.5, 460);
        base("烧结工艺清单", 0.5, 2, 460);
        base("烧结工艺清单", 1d, 1, 919);
        base("烧结工艺清单", null, 2, 1838);
        base("烧结工艺清单", 0d, 1, 919);
        base("X烧结工艺清单", 0.5, 2, 1838);
        base("", 0.5, 1, 919);
        var route = List.<Map<String,Object>>of(Map.of("工序名称","投料","换算率",1),
                Map.of("工序名称","成型","换算率",0.5), Map.of("工序名称","切炭","换算率",1));
        var done = Map.of("投料",919d,"成型",460d);
        var steps = ProcessFlow.steps(route,919,Map.of("成型",459.5),done);
        eq(steps.get(1).planQty(),460);
        eq(steps.get(1).avail(),460);
        eq(steps.get(1).reportLimit(false,919,3),460);
        eq(steps.get(2).avail(),919);
        // 500 支计划，3% 只放大一次：515 支折成 258 根，最后一根不能放出第 516 支。
        var extra = ProcessFlow.steps(route,500,Map.of(),Map.of("投料",515d,"成型",258d));
        eq(extra.getFirst().reportLimit(true,500,3),515);
        eq(extra.get(1).reportLimit(false,500,3),258);
        eq(extra.get(1).doneBase(),515);
        eq(extra.getLast().reportLimit(false,500,3),515);
        eq(extra.getLast().reportLimit(false,500,0),500);
        eq(extra.getFirst().reportLimit(true,500,0.25),501.25);
        eq(ProcessFlow.planLimit(1.2345,3),1.2715);
        var fractional = ProcessFlow.steps(List.of(Map.of("工序名称","切炭","换算率",0.29)),
                100,Map.of("切炭",29d),Map.of()).getFirst();
        eq(fractional.reportLimit(true,100,0),29);
        eq(fractional.reportLimit(true,100,3),29.87);
        var thirds = ProcessFlow.steps(List.of(Map.of("工序名称","切炭","换算率",3),
                Map.of("工序名称","装箱","换算率",1)),100,Map.of(),Map.of("切炭",2d));
        eq(thirds.getLast().reportLimit(false,100,3),0.6666);
        ProcessFlow.assertNoNegativeWip(extra,500,"GD-TEST");
        var partial = ProcessFlow.steps(route,500,Map.of(),Map.of("投料",500d,"成型",250d));
        eq(partial.get(1).reportLimit(false,500,3),250);
        eq(partial.getLast().reportLimit(false,500,3),500);
        eq(ProcessFlow.steps(route,500,Map.of(),Map.of()).get(1).reportLimit(false,500,3),0);
        var firstCut = ProcessFlow.steps(route.subList(1,3),500,Map.of(),Map.of("成型",258d));
        eq(firstCut.getFirst().reportLimit(true,500,3),258);
        eq(firstCut.getLast().reportLimit(false,500,3),515);
        try {
            ProcessFlow.assertNoNegativeWip(ProcessFlow.steps(route,500,Map.of(),
                    Map.of("投料",500d,"成型",258d)),500,"GD-TEST");
            throw new AssertionError("上道撤回导致已经消耗的数量不足时必须拦截");
        } catch (IllegalStateException expected) {
            if (!expected.getMessage().contains("超过可加工量")) throw expected;
            checks++;
        }
        eq(ProcessFlow.steps(route,919,Map.of(),Map.of("投料",51d)).get(1).avail(),25.5);
        eq(FormingPlan.finished("成型", 1000, 0.3334, 3001),3000);
        var trace = new ProcessTaskService(null,null).stepsSummary(route,919,done,Map.of(),Map.of());
        eq(trace.get("进度"),100);
        eq(trace.get("产出"),919);
        var multi = new JdbcTemplate() {
            @Override public List<Map<String,Object>> queryForList(String sql, Object... params) {
                if (!sql.contains("GROUP BY p.id")) throw new AssertionError(sql);
                return List.of(Map.of("pl_sl", 51, "rate", 0.5), Map.of("pl_sl", 51, "rate", 0.5),
                        Map.of("pl_sl", 3000, "rate", 0.3334));
            }
        };
        eq(new ProcessTaskService(multi,null).processPlanQty("GD", "成型"), 1052);
        split(200,919,0);
        split(159,918,1);
        System.out.println("[PASS] FormingPlanTest " + checks + " checks");
    }
}
