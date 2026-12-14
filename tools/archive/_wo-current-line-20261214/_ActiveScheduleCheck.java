import com.yinjia.mes.service.*;
import org.springframework.beans.factory.config.YamlPropertiesFactoryBean;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

import java.util.*;
import java.util.stream.Collectors;

/** 直接调用只读 service，避免触发控制器自动转序。两个开发账套逐线核对。 */
public class _ActiveScheduleCheck {
    static void check(boolean ok, String msg) {
        if (!ok) throw new AssertionError(msg);
    }

    static double num(Map<String, Object> r, String key) {
        return ((Number) r.get(key)).doubleValue();
    }

    static String key(Map<String, Object> r) {
        return r.get("加工单号") + "#" + r.get("工单行号");
    }

    static void compare(List<Map<String, Object>> rows, Map<String, Object> result, String source) {
        var others = (List<?>) result.get("行");
        check(rows.size() == others.size(), source + " 行数");
        var ops = rows.stream().collect(Collectors.toMap(r -> r.get("行id").toString(), r -> r.get("当前工序")));
        for (Object o : others) {
            Map<?, ?> r = (Map<?, ?>) o;
            Object op = ops.remove(r.get("行id").toString());
            check(Objects.equals(op, r.get("工序")), source + " 工序 " + r.get("行id") + " " + op + " / " + r.get("工序"));
        }
        check(ops.isEmpty(), source + " 缺行");
    }

    static void verify(JdbcTemplate jdbc) {
        var board = new ScheduleBoardService(jdbc);
        var days = new WorkOrderDayPlanService(jdbc, board);
        var finished = jdbc.queryForList("SELECT TOP 1 id,pl_no FROM dbo.plang p WHERE ISNULL(p.asp_cancel,'N')<>'Y' AND "
                + PlangDone.done("p") + " ORDER BY p.id DESC");
        if (!finished.isEmpty()) {
            var sample = finished.getFirst();
            var trace = board.trace(sample.get("pl_no").toString(), ((Number) sample.get("id")).longValue());
            check("按工单行".equals(((Map<?, ?>) trace.get("头")).get("追溯口径")), "完工行无法追溯");
            System.out.println("trace PASS id=" + sample.get("id"));
        }
        var expected = new HashMap<String, String>();
        var sql = "SELECT p.pl_no AS 加工单号,p.pl_xc AS 工单行号,p.scx AS 生产线 "
                + "FROM dbo.plang p WHERE ISNULL(p.asp_cancel,'N')<>'Y' AND ISNULL(p.scx,'')<>'' AND "
                + PlangClose.notClosed("p") + " AND " + PlangDone.notDone("p")
                + " AND EXISTS(SELECT 1 FROM dbo.plang_pc pc WHERE pc.plang_id=p.id AND ISNULL(pc.asp_cancel,'N')<>'Y')";
        for (var r : jdbc.queryForList(sql)) expected.put(key(r), String.valueOf(r.get("生产线")));
        var seen = new HashSet<String>();
        var lines = board.linesSummary("", "");
        for (var l : lines) {
            String line = l.get("生产线").toString();
            var rows = board.scheduled(line, "");
            double planned = 0, reported = 0, left = 0;
            for (var r : rows) {
                String k = key(r);
                check(seen.add(k), "重复 " + k);
                check(line.equals(expected.get(k)) && line.equals(r.get("生产线")), "归线错误 " + k);
                check(Set.of("在产", "未完工").contains(r.get("生产状态")), "历史行 " + k);
                double plan = num(r, "本线排产数量"), done = num(r, "当前工序完工量");
                planned += plan;
                reported += done;
                left += Math.max(0, plan - done);
            }
            check(rows.size() == num(l, "本线行数") && Math.abs(planned - num(l, "本线排产数量")) < 0.0001
                    && Math.abs(reported - num(l, "本线已报完工量")) < 0.0001
                    && Math.abs(left - num(l, "本线未完工量")) < 0.0001, "汇总错误 " + line);
            if (!rows.isEmpty() || line.equals("2号车间")) {
                compare(rows, days.data(List.of(), line, null, ""), "日计划 " + line);
                compare(rows, days.planSheet(line, ""), "排单计划 " + line);
            }
            if (line.equals("2号车间") || rows.stream().anyMatch(r -> key(r).equals("GD-2026-11-0008#1"))) {
                System.out.printf("%s rows=%d plan=%.2f done=%.2f left=%.2f sample=%s%n", line, rows.size(),
                        planned, reported, left, rows.stream().filter(r -> key(r).equals("GD-2026-11-0008#1"))
                                .map(r -> r.get("当前工序")).toList());
            }
        }
        check(seen.equals(expected.keySet()), "遗漏任务 " + expected.keySet().stream().filter(k -> !seen.contains(k)).toList());
        var all = board.scheduled("", "");
        check(all.size() == seen.size(), "全线行数与逐线合计不同");
        compare(all, days.planSheet("", ""), "全线打印");
        check(board.scheduled("", "__no_such_workshop__").isEmpty(), "车间权限");
        System.out.printf("PASS lines=%d active=%d unique=%d%n", lines.size(), all.size(), seen.size());
    }

    public static void main(String[] args) {
        var config = new YamlPropertiesFactoryBean();
        config.setResources(new ClassPathResource("application.yml"));
        var props = Objects.requireNonNull(config.getObject());
        for (String prefix : List.of("spring.datasource.", "yinjia.test-datasource.")) {
            String url = props.getProperty(prefix + "url");
            check(url.startsWith("jdbc:sqlserver://localhost:"), "仅限本地开发库");
            try (var ds = new SingleConnectionDataSource(url, props.getProperty(prefix + "username"),
                    props.getProperty(prefix + "password"), true)) {
                var jdbc = new JdbcTemplate(ds);
                System.out.println(jdbc.queryForObject("SELECT DB_NAME()", String.class));
                verify(jdbc);
            }
        }
    }
}
