package com.yinjia.mes.service;

import org.springframework.jdbc.core.JdbcTemplate;
import java.lang.reflect.InvocationTargetException;
import java.util.List;
import java.util.Map;

/** 同号两行，报工在第二行。只模拟 JDBC，验证预排改量、工序任务审核及弃审。 */
public class ProcessTaskGuardTest extends JdbcTemplate {
    private int planWrites;
    private double progress;
    private final ProcessTaskService tasks = new ProcessTaskService(this, null) {
        @Override public Map<String,Object> applyNextProcess(String no, Long rowId, String user) {
            if (!"GD".equals(no) || rowId != 2L) throw new AssertionError("转序串行");
            return Map.of();
        }
    };

    @Override public Map<String,Object> queryForMap(String sql, Object... args) {
        if (!sql.contains("FROM dbo.plang WHERE id=? AND pl_no=?")) throw new AssertionError(sql);
        return Map.of("pl_sl",100,"rk_sl",0,"工艺路线","R");
    }
    @Override public List<Map<String,Object>> queryForList(String sql, Object... args) {
        if (sql.contains("GROUP BY s.gxdm")) {
            if (!sql.contains("p.pl_no=s.gldh") || !sql.contains("s.gldh=? AND p.id=?")
                    || !sql.contains(WoReportService.APPROVED_ON_ROW) || !List.of(args).equals(List.of("GD",2L)))
                throw new AssertionError(sql);
            return List.of(Map.of("op","组装","qty",60), Map.of("op","装箱","qty",60),
                    Map.of("op","切炭","qty",150));
        }
        if (sql.contains(" AS 报工数量")) {
            if (!sql.contains(WoReportService.ON_ROW) || !sql.contains("HAVING COUNT(*)=1")) throw new AssertionError(sql);
            return List.of(Map.of("工单号","GD","工序","组装","报工数量",60,"工单行id",2L));
        }
        if (sql.contains("FROM dbo.wo_progress")) {
            if (!sql.contains("单据编号=? AND 工单行id=? AND 工序=?")
                    || !List.of(args).equals(List.of("GD",2L,"组装"))) throw new AssertionError(sql);
            return List.of(Map.of("id",27L,"计划数量",100,"完成数量",progress));
        }
        if (sql.contains("FROM dbo.wo_process_line")) return List.of();
        throw new AssertionError(sql);
    }
    @Override public <T> List<T> queryForList(String sql, Class<T> type, Object... args) {
        if (sql.contains("工艺路线")) return List.of();
        throw new AssertionError(sql);
    }
    @Override public <T> T queryForObject(String sql, Class<T> type, Object... args) {
        if (sql.contains("FROM dbo.bs_route")) return type.cast("切炭".equals(args[1]) ? 3d : 1d);
        if (sql.contains("ISNULL(pl_sl,0)")) return type.cast(100d);
        throw new AssertionError(sql);
    }
    @Override public int update(String sql, Object... args) {
        if (sql.startsWith("UPDATE dbo.wo_progress")) {
            if (!args[3].equals(27L)) throw new AssertionError("更新了别行任务");
            progress = ((Number)args[0]).doubleValue();
        } else if (sql.startsWith("UPDATE dbo.plang SET pl_sl")) planWrites++;
        else if (!sql.startsWith("UPDATE pc SET") && !sql.startsWith("INSERT INTO yj_usage_log"))
            throw new AssertionError(sql);
        return 1;
    }
    public static void main(String[] args) throws ReflectiveOperationException {
        var db = new ProcessTaskGuardTest();
        var change = ProcessTaskService.class.getDeclaredMethod("applyRowPlanQty",
                Object.class, String.class, double.class, String.class);
        change.setAccessible(true);
        // 切炭 150 折 50，组装/装箱各 60，成品下限是 60。
        var done = WoReportService.completed(db,"GD",2L,"R",100d);
        if (done.raw()!=150 || done.finished()!=60) throw new AssertionError("切单未按各工序分别折算");
        change.invoke(db.tasks,2L,"GD",90d,"tester");
        change.invoke(db.tasks,2L,"GD",60d,"tester");
        try {
            change.invoke(db.tasks,2L,"GD",59d,"tester");
            throw new AssertionError("低于已完工量仍可改量");
        } catch (InvocationTargetException e) {
            if (!(e.getCause() instanceof IllegalStateException x) || !x.getMessage().contains("已完成报工量 60")) throw e;
        }
        if (db.planWrites != 2) throw new AssertionError("改量次数异常");
        db.tasks.onReport("WO_REPORT","BG","tester");
        if (db.progress != 60) throw new AssertionError("任务未回写");
        db.tasks.onUnreport("WO_REPORT","BG","tester");
        if (db.progress != 0) throw new AssertionError("任务未冲回");
        System.out.println("[PASS] ProcessTaskGuardTest");
    }
}
