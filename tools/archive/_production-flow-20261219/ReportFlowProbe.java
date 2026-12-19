import com.yinjia.mes.service.ProcessFlow;
import com.yinjia.mes.service.WoReportService;
import org.springframework.jdbc.core.JdbcTemplate;
import java.util.List;
import java.util.Map;

/** 工单行排产 100，路线组装→装箱。仅模拟查询结果，绝不连接数据源。 */
public class ReportFlowProbe extends JdbcTemplate {
    private static final List<Map<String,Object>> ROUTE = List.of(
        Map.of("工序名称", "组装", "换算率", 1), Map.of("工序名称", "装箱", "换算率", 1));
    private final double upstream, requested;
    private final String op;

    ReportFlowProbe(double upstream, String op, double requested) {
        this.upstream = upstream;
        this.op = op;
        this.requested = requested;
    }

    @Override public int update(String sql, Object... args) {
        // 提交前补行号与日期，本例行号、日期都已存在。
        if (sql.contains("dbo.scjl") && !sql.contains("wgzt")) return 0;
        throw new AssertionError(sql);
    }
    @Override public List<Map<String,Object>> queryForList(String sql, Object... args) {
        if (sql.contains("AS own_xc")) return List.of(Map.of(
            "id", 1, "gldh", "DEMO", "own_xc", 1, "gxdm", op, "sl", requested));
        if (sql.contains("FROM dbo.bs_route")) return ROUTE;
        if (sql.contains("AS xc")) return List.of(Map.of("xc", 1, "batch", "B1"));
        if (sql.contains("FROM dbo.wo_process_line")) return List.of();
        throw new AssertionError(sql);
    }
    @Override public <T> List<T> queryForList(String sql, Class<T> type, Object... args) {
        if (sql.startsWith("SELECT id FROM dbo.plang ")) return List.of(type.cast(10L));
        if (sql.contains("[工艺路线]")) return List.of(type.cast("R"));
        throw new AssertionError(sql);
    }
    @Override public <T> T queryForObject(String sql, Class<T> type, Object... args) {
        if (sql.contains("SUM(ISNULL(s.sl")) return type.cast("组装".equals(args[1]) ? upstream : 0d);
        if (sql.contains("ISNULL(pl_sl,0)")) return type.cast(100d);
        if (sql.contains("ISNULL(r.换算率,1)")) return type.cast(1d);
        throw new AssertionError(sql);
    }
    @Override public Map<String,Object> queryForMap(String sql, Object... args) {
        if (sql.contains("FROM dbo.plang_pc pc")) return Map.of("pl_sl",100,"plang_id",10L,"pc_batch","B1");
        throw new AssertionError(sql);
    }

    private void checkSubmission() {
        try {
            new WoReportService(this, null).validateBeforeSubmit("WO_REPORT", "DEMO-1");
            System.out.printf("组装已审 %.0f，申请%s %.0f → 校验放行%n", upstream, op, requested);
        } catch (IllegalStateException e) {
            System.out.printf("组装已审 %.0f，申请%s %.0f → %s%n", upstream, op, requested, e.getMessage());
        }
    }
    private static void checkReversal(double assembly, double pack) {
        var flow = ProcessFlow.steps(ROUTE, 100, Map.of(), Map.of("组装", assembly, "装箱", pack));
        try {
            ProcessFlow.assertNoNegativeWip(flow, 100, "DEMO");
            System.out.println("弃审后余量校验放行 " + flow);
        } catch (IllegalStateException e) {
            System.out.println(e.getMessage());
        }
    }
    public static void main(String[] args) {
        new ReportFlowProbe(0, "装箱", 100).checkSubmission();
        new ReportFlowProbe(1, "装箱", 100).checkSubmission();
        new ReportFlowProbe(1, "装箱", 1).checkSubmission();
        var last = ProcessFlow.steps(ROUTE, 100, Map.of(), Map.of("装箱", 100d)).getLast();
        System.out.println("若组装 0、装箱已审 100，末道完工判据 " + last.full(100));
        new ReportFlowProbe(0, "组装", 101).checkSubmission();
        new ReportFlowProbe(101, "装箱", 1).checkSubmission();
        checkReversal(101, 0);
        checkReversal(0, 1);
    }
}
