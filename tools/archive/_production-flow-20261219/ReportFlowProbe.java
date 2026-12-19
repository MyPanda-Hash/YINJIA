import com.yinjia.mes.service.ProcessFlow;
import com.yinjia.mes.service.WoReportService;
import org.springframework.jdbc.core.JdbcTemplate;
import java.util.List;
import java.util.Map;

/** 工单行排产 100。覆盖提交、审核、弃审校验，数据源仅为下面的内存模拟。 */
public class ReportFlowProbe extends JdbcTemplate {
    private static final List<Map<String,Object>> ROUTE = List.of(
        Map.of("工序名称", "组装", "换算率", 1), Map.of("工序名称", "装箱", "换算率", 1));
    private final double upstream, requested;
    private final String op;
    private double packed;
    private List<Map<String,Object>> route = ROUTE;
    private List<Map<String,Object>> ledger = List.of();
    private boolean posted;
    private static int checks;

    ReportFlowProbe(double upstream, String op, double requested) {
        this.upstream = upstream;
        this.op = op;
        this.requested = requested;
    }

    @Override public int update(String sql, Object... args) {
        // 提交前补行号与日期，本例行号、日期都已存在。
        if (sql.contains("dbo.scjl") && !sql.contains("wgzt")) return 0;
        if (sql.contains("wgzt=N'Y'")) {
            posted = true;
            return 1;
        }
        throw new AssertionError(sql);
    }
    @Override public List<Map<String,Object>> queryForList(String sql, Object... args) {
        if (sql.contains("AS own_xc")) return List.of(Map.of(
            "id", 1, "gldh", "DEMO", "own_xc", 1, "gxdm", op, "sl", requested));
        if (sql.contains("FROM dbo.bs_route")) return route;
        if (sql.contains("AS xc")) return List.of(Map.of("xc", 1, "batch", "B1"));
        if (sql.contains("FROM dbo.wo_process_line")) return ledger;
        throw new AssertionError(sql);
    }
    @Override public <T> List<T> queryForList(String sql, Class<T> type, Object... args) {
        if (sql.startsWith("SELECT id FROM dbo.plang ")) return List.of(type.cast(10L));
        if (sql.contains("[工艺路线]")) return route.isEmpty() ? List.of() : List.of(type.cast("R"));
        throw new AssertionError(sql);
    }
    @Override public <T> T queryForObject(String sql, Class<T> type, Object... args) {
        if (sql.contains("s.id<>?") && (!sql.contains("p.pl_no=s.gldh")
                || !sql.contains("s.[工单行号]=p.pl_xc") || !sql.contains("NULLIF(s.[批次号],N'')")
                || !sql.contains("q.id<>p.id") || !args[3].equals(10L))) throw new AssertionError(sql);
        if (sql.contains("SUM(ISNULL(s.sl")) return type.cast("组装".equals(args[1]) ? upstream :
                "装箱".equals(args[1]) ? packed : 0d);
        if (sql.contains("ISNULL(pl_sl,0)")) return type.cast(100d);
        if (sql.contains("jc_no LIKE")) return type.cast(0);
        throw new AssertionError(sql);
    }
    @Override public Map<String,Object> queryForMap(String sql, Object... args) {
        if (sql.contains("FROM dbo.plang_pc pc")) return Map.of("pl_sl",100,"plang_id",10L,"pc_batch","B1");
        throw new AssertionError(sql);
    }

    private static void expect(String reason, Runnable test) {
        try {
            test.run();
            if (reason != null) throw new AssertionError("未拦截 " + reason);
        } catch (IllegalStateException e) {
            if (reason == null || !e.getMessage().contains(reason)) throw e;
        }
        checks++;
    }
    private void check(String reason) {
        var service = new WoReportService(this, null);
        expect(reason, () -> service.validateBeforeSubmit("WO_REPORT", "DEMO-1"));
        expect(reason, () -> service.post("WO_REPORT", "DEMO-1", "tester"));
        if (posted != (reason == null)) throw new AssertionError("审核写入与预期不符");
    }
    private static void checkReversal(double assembly, double pack, String reason) {
        var flow = ProcessFlow.steps(ROUTE, 100, Map.of(), Map.of("组装", assembly, "装箱", pack));
        expect(reason, () -> ProcessFlow.assertNoNegativeWip(flow, 100, "DEMO"));
    }
    private static ReportFlowProbe legacy(double upstream, String op, double requested) {
        var probe = new ReportFlowProbe(upstream, op, requested);
        probe.route = List.of();
        probe.ledger = List.of(Map.of("工序","组装","计划数量",100), Map.of("工序","装箱","计划数量",100));
        return probe;
    }
    public static void main(String[] args) {
        String noInput = "前道工序「组装」";
        String tooMany = "报工数量超出可报上限";
        new ReportFlowProbe(0, "装箱", 100).check(noInput);
        new ReportFlowProbe(1, "装箱", 100).check(tooMany);
        new ReportFlowProbe(1, "装箱", 1).check(null);
        new ReportFlowProbe(50, "装箱", 50.5).check(tooMany);
        new ReportFlowProbe(0, "组装", 101).check(null);
        new ReportFlowProbe(0, "组装", 102).check(tooMany);
        new ReportFlowProbe(101, "装箱", 101).check(null);
        new ReportFlowProbe(100, "装箱", 101).check(tooMany);
        new ReportFlowProbe(0, "切炭", 1).check("不在工单");
        var partial = new ReportFlowProbe(50, "装箱", 10);
        partial.packed = 41;
        partial.check(tooMany);
        var scaled = new ReportFlowProbe(25, "装箱", 50);
        scaled.route = List.of(Map.of("工序名称","组装","换算率",0.5), ROUTE.getLast());
        scaled.check(null);
        var three = new ReportFlowProbe(100, "打包", 1);
        three.route = List.of(ROUTE.getFirst(), ROUTE.getLast(), Map.of("工序名称","打包","换算率",1));
        three.check("前道工序「装箱」");
        legacy(0, "组装", 100).check(null);
        legacy(0, "装箱", 1).check(noInput);
        legacy(1, "装箱", 1).check(null);
        var old = legacy(0, "旧工序", 100);
        old.ledger = List.of();
        old.check(null);
        checkReversal(101, 0, null);
        checkReversal(0, 1, "不能弃审");
        checkReversal(50, 50, null);
        checkReversal(50, 50.5, "不能弃审");
        System.out.println("[PASS] ReportFlowProbe " + checks + " checks");
    }
}
